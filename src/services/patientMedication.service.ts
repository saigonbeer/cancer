import { prisma } from '@/lib/db';
import { checkDrugInteractions } from './prescription.service';
import { DAY_MS, startOfDay, isActiveOn, leadingNumber, timesOf, atTime } from '@/lib/medicationSchedule';

export type DoseStatusValue = 'TAKEN' | 'MISSED';
export { timesOf };

async function patientProfileId(userId: string) {
  const profile = await prisma.patientProfile.findUnique({ where: { userId }, select: { id: true } });
  return profile?.id ?? null;
}

/** Đơn hiện hành + tuân thủ 7 ngày gần nhất, theo patientId trực tiếp — dùng cho cả trang bệnh nhân và màn hồ sơ của bác sĩ. */
export async function getPatientAdherenceSummary(patientId: string) {
  const now = new Date();
  const today = startOfDay(now);
  const weekStart = new Date(today.getTime() - 6 * DAY_MS);

  const [prescriptions, logs] = await Promise.all([
    prisma.prescription.findMany({
      where: { visit: { patientId } },
      include: { items: true },
      orderBy: { prescribedAt: 'desc' },
    }),
    prisma.doseLog.findMany({
      where: { patientId },
      orderBy: { scheduledAt: 'desc' },
      take: 1000,
    }),
  ]);

  const activeItems = prescriptions.flatMap((pr) =>
    pr.items
      .filter((it) => isActiveOn(pr.prescribedAt, it.duration, today))
      .map((it) => {
        const takenLogs = logs.filter((l) => l.prescriptionItemId === it.id && l.status === 'TAKEN').length;
        const perDose = leadingNumber(it.dose) ?? 1;
        return {
          id: it.id,
          drugName: it.drugName,
          dose: it.dose,
          unit: it.unit,
          frequency: it.frequency,
          duration: it.duration,
          quantity: it.quantity,
          takenQuantity: takenLogs * perDose,
          totalQuantity: leadingNumber(it.quantity),
        };
      })
  );

  let expected = 0;
  for (let d = weekStart; d.getTime() <= today.getTime(); d = new Date(d.getTime() + DAY_MS)) {
    for (const pr of prescriptions) {
      for (const it of pr.items) {
        if (!isActiveOn(pr.prescribedAt, it.duration, d)) continue;
        for (const time of timesOf(it.reminderTimes)) {
          if (atTime(d, time).getTime() <= now.getTime()) expected++;
        }
      }
    }
  }
  const weekLogs = logs.filter((l) => l.scheduledAt.getTime() >= weekStart.getTime());
  const taken = Math.min(weekLogs.filter((l) => l.status === 'TAKEN').length, expected);

  return {
    activeItems,
    adherence: { taken, expected, percent: expected > 0 ? Math.round((taken / expected) * 100) : null },
  };
}

/** Tổng hợp dữ liệu cho trang thuốc của bệnh nhân: đơn hiện hành, liều hôm nay, tuân thủ và lịch sử. */
export async function getPatientMedicationView(userId: string) {
  const patientId = await patientProfileId(userId);
  if (!patientId) {
    return { activeItems: [], today: [], adherence: { taken: 0, expected: 0, percent: null }, history: [], interactions: [] };
  }

  const now = new Date();
  const today = startOfDay(now);
  const weekStart = new Date(today.getTime() - 6 * DAY_MS);

  const [prescriptions, logs] = await Promise.all([
    prisma.prescription.findMany({
      where: { visit: { patientId } },
      include: { items: true },
      orderBy: { prescribedAt: 'desc' },
    }),
    prisma.doseLog.findMany({
      where: { patientId },
      include: { prescriptionItem: { select: { drugName: true, dose: true, unit: true } } },
      orderBy: { scheduledAt: 'desc' },
      take: 1000,
    }),
  ]);

  const logKey = (itemId: string, at: Date) => `${itemId}|${at.toISOString()}`;
  const logByKey = new Map(logs.map((l) => [logKey(l.prescriptionItemId, l.scheduledAt), l.status as DoseStatusValue]));

  // Đơn hiện hành: các thuốc đang trong thời gian dùng hôm nay.
  const activeItems = prescriptions.flatMap((pr) =>
    pr.items
      .filter((it) => isActiveOn(pr.prescribedAt, it.duration, today))
      .map((it) => {
        const takenLogs = logs.filter((l) => l.prescriptionItemId === it.id && l.status === 'TAKEN').length;
        const perDose = leadingNumber(it.dose) ?? 1;
        return {
          id: it.id,
          drugName: it.drugName,
          dose: it.dose,
          unit: it.unit,
          frequency: it.frequency,
          duration: it.duration,
          quantity: it.quantity,
          times: timesOf(it.reminderTimes),
          takenQuantity: takenLogs * perDose,
          totalQuantity: leadingNumber(it.quantity),
        };
      })
  );

  // Liều hôm nay.
  const todayDoses = activeItems
    .flatMap((it) =>
      it.times.map((time) => {
        const at = atTime(today, time);
        return {
          itemId: it.id,
          drugName: it.drugName,
          dose: [it.dose, it.unit].filter(Boolean).join(' '),
          time,
          scheduledAt: at.toISOString(),
          status: logByKey.get(logKey(it.id, at)) ?? null,
          due: at.getTime() <= now.getTime(),
        };
      })
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

  // Tuân thủ 7 ngày: liều đã đến giờ so với liều đã ghi nhận là đã uống.
  let expected = 0;
  for (let d = weekStart; d.getTime() <= today.getTime(); d = new Date(d.getTime() + DAY_MS)) {
    for (const pr of prescriptions) {
      for (const it of pr.items) {
        if (!isActiveOn(pr.prescribedAt, it.duration, d)) continue;
        for (const time of timesOf(it.reminderTimes)) {
          if (atTime(d, time).getTime() <= now.getTime()) expected++;
        }
      }
    }
  }
  const weekLogs = logs.filter((l) => l.scheduledAt.getTime() >= weekStart.getTime());
  const taken = Math.min(weekLogs.filter((l) => l.status === 'TAKEN').length, expected);

  const history = logs.slice(0, 20).map((l) => ({
    id: l.id,
    scheduledAt: l.scheduledAt.toISOString(),
    drugName: l.prescriptionItem.drugName,
    status: l.status,
  }));

  // Tương tác thuốc: đối chiếu toàn bộ thuốc đang dùng hiện hành, không chỉ trong 1 đơn.
  const activeDrugNames = Array.from(new Set(activeItems.map((it) => it.drugName)));
  const rawInteractions = activeDrugNames.length < 2 ? [] : (await checkDrugInteractions(activeDrugNames)).interactions;
  const interactions = rawInteractions.map((i) => ({
    id: i.id,
    severity: i.severity,
    description: i.description,
    drugA: i.drugA.name,
    drugB: i.drugB.name,
  }));

  return {
    activeItems,
    today: todayDoses,
    adherence: { taken, expected, percent: expected > 0 ? Math.round((taken / expected) * 100) : null },
    history,
    interactions,
  };
}

/** Ghi nhận đã uống hoặc bỏ lỡ một liều. Chỉ cho phép thao tác trên thuốc của chính bệnh nhân. */
export async function recordDose(userId: string, itemId: string, scheduledAt: Date, status: DoseStatusValue) {
  const patientId = await patientProfileId(userId);
  if (!patientId) throw new Error('Không tìm thấy hồ sơ bệnh nhân');

  const item = await prisma.prescriptionItem.findFirst({
    where: { id: itemId, prescription: { visit: { patientId } } },
    select: { id: true },
  });
  if (!item) throw new Error('Không tìm thấy thuốc trong đơn của bạn');

  return prisma.doseLog.upsert({
    where: { prescriptionItemId_scheduledAt: { prescriptionItemId: itemId, scheduledAt } },
    create: { patientId, prescriptionItemId: itemId, scheduledAt, status },
    update: { status, recordedAt: new Date() },
  });
}
