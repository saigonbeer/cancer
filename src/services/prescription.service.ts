import { prisma } from '@/lib/db';
import { assertPermission } from '@/lib/rbac';
import { assertOwnsPatient } from '@/lib/ownership';
import { startOfDay, isActiveOn } from '@/lib/medicationSchedule';
import { matchDrugs, normalizeDrugName } from '@/lib/drugMatch';
import type { Role } from '@/lib/auth';

/** Tên các thuốc đang trong thời gian sử dụng hiện hành của bệnh nhân (gộp mọi đơn, không trùng lặp). */
export async function getActiveDrugNames(patientId: string): Promise<string[]> {
  const today = startOfDay(new Date());
  const prescriptions = await prisma.prescription.findMany({
    where: { visit: { patientId } },
    include: { items: true },
  });

  const names = new Set<string>();
  for (const pr of prescriptions) {
    for (const item of pr.items) {
      if (isActiveOn(pr.prescribedAt, item.duration, today)) names.add(item.drugName);
    }
  }
  return Array.from(names);
}

/** Tương tác giữa các thuốc, kèm những thuốc chưa kiểm tra được: ngoài danh mục hoặc chưa có dữ liệu tương tác. */
export async function checkDrugInteractions(drugNames: string[]) {
  if (drugNames.length === 0) return { interactions: [], uncheckedDrugs: [] };

  const catalog = await prisma.catalogDrug.findMany({
    select: {
      id: true, name: true, abbreviation: true, alternateNames: true,
      _count: { select: { interactionsA: true, interactionsB: true } }
    }
  });
  const matched = matchDrugs(drugNames, catalog);
  const idsWithData = new Set(catalog.filter((d) => d._count.interactionsA + d._count.interactionsB > 0).map((d) => d.id));
  const uncheckedDrugs = drugNames.filter(
    (name) => !Array.from(matched.get(normalizeDrugName(name)) ?? []).some((id) => idsWithData.has(id))
  );
  if (matched.size < 2) return { interactions: [], uncheckedDrugs };

  const drugIds = Array.from(new Set(Array.from(matched.values()).flatMap((ids) => Array.from(ids))));
  const candidates = await prisma.drugInteraction.findMany({
    where: {
      OR: [
        { drugAId: { in: drugIds }, drugBId: { in: drugIds } }
      ]
    },
    include: {
      drugA: true,
      drugB: true
    }
  });

  // Một tên có thể trỏ tới nhiều mục danh mục; chỉ giữ tương tác giữa hai thuốc khác nhau.
  const groups = Array.from(matched.values());
  const interactions = candidates.filter((i) =>
    groups.some((a) => a.has(i.drugAId) && groups.some((b) => b !== a && b.has(i.drugBId)))
  );

  return { interactions, uncheckedDrugs };
}

export async function createPrescription(
  visitId: string,
  items: Array<{
    drugName: string;
    dose?: string;
    unit?: string;
    frequency?: string;
    duration?: string;
    quantity?: string;
    reminderTimes?: string;
  }>,
  role: Role,
  doctorUserId: string,
  ack?: { confirmed: boolean; note?: string }
) {
  await assertPermission('medications', role);

  const visit = await prisma.visit.findUnique({ where: { id: visitId }, select: { patientId: true } });
  if (!visit) throw new Error('Không tìm thấy lượt khám.');
  await assertOwnsPatient(visit.patientId, doctorUserId, role);

  const doctorProfile = await prisma.doctorProfile.findUnique({ where: { userId: doctorUserId }, select: { id: true } });

  // Đối chiếu tương tác với TOÀN BỘ thuốc bệnh nhân đang dùng (mọi đơn còn hiệu lực),
  // không chỉ các thuốc vừa nhập trong đơn này — khớp với cách bệnh nhân đang được cảnh báo.
  const activeDrugNames = await getActiveDrugNames(visit.patientId);
  const newDrugNames = items.map((i) => i.drugName);
  const drugNames = Array.from(new Set([...activeDrugNames, ...newDrugNames]));
  const { interactions, uncheckedDrugs } = await checkDrugInteractions(drugNames);
  const newUnchecked = uncheckedDrugs.filter((name) => newDrugNames.includes(name));

  // Có tương tác, hoặc thuốc mới kê chưa kiểm tra được, mà bác sĩ chưa xác nhận: không lưu đơn.
  if ((interactions.length > 0 || newUnchecked.length > 0) && !ack?.confirmed) {
    return { needsAck: true as const, interactions, uncheckedDrugs };
  }
  if (interactions.length > 0 && !ack?.note?.trim()) {
    throw new Error('Vui lòng nhập lý do vẫn kê đơn khi có tương tác thuốc.');
  }

  const ackNote = [
    ack?.note?.trim(),
    newUnchecked.length > 0 ? `Chưa kiểm tra được tương tác của: ${newUnchecked.join(', ')}` : undefined,
  ].filter(Boolean).join('. ');

  const prescription = await prisma.prescription.create({
    data: {
      visitId,
      prescribedById: doctorProfile?.id,
      interactionAckAt: interactions.length > 0 ? new Date() : undefined,
      interactionAckNote: ackNote || undefined,
      items: {
        create: items.map((item) => ({
          drugName: item.drugName,
          dose: item.dose,
          unit: item.unit,
          frequency: item.frequency,
          duration: item.duration,
          quantity: item.quantity,
          reminderTimes: item.reminderTimes
        }))
      }
    },
    include: { items: true, prescribedByDoctor: { select: { user: { select: { name: true } } } } }
  });

  return { needsAck: false as const, prescription, interactions, uncheckedDrugs };
}

export async function getPrescriptionsByPatient(patientId: string, doctorUserId: string, role: Role) {
  await assertOwnsPatient(patientId, doctorUserId, role);
  return prisma.prescription.findMany({
    where: {
      visit: { patientId }
    },
    include: {
      items: true,
      prescribedByDoctor: { select: { user: { select: { name: true } } } },
      visit: {
        select: { visitDate: true, type: true }
      }
    },
    orderBy: { prescribedAt: 'desc' }
  });
}

/** Các đơn thuốc do chính bác sĩ này kê (tra theo Visit.doctorId), không giới hạn theo bệnh nhân. */
export async function getPrescriptionsByDoctor(doctorUserId: string, take = 50) {
  const profile = await prisma.doctorProfile.findUnique({ where: { userId: doctorUserId }, select: { id: true } });
  if (!profile) return [];

  return prisma.prescription.findMany({
    where: { visit: { doctorId: profile.id } },
    include: {
      items: true,
      prescribedByDoctor: { select: { user: { select: { name: true } } } },
      visit: {
        select: {
          visitDate: true,
          type: true,
          patient: { select: { id: true, patientCode: true, user: { select: { name: true } } } },
        },
      },
    },
    orderBy: { prescribedAt: 'desc' },
    take,
  });
}
