"use client";

import { useState } from "react";

const ROLE_HOME: Record<string, string> = {
  DOCTOR: "/doctor",
  PATIENT: "/patient",
  ADMIN: "/admin",
};

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Đăng nhập thất bại.");
        return;
      }
      const home = ROLE_HOME[data.user.role] || "/login";
      window.location.href = home;
    } catch {
      setError("Không thể kết nối đến máy chủ.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div style={{ width: "100%", maxWidth: 420, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.04em", color: "var(--teal)", textAlign: "center" }}>
            BỆNH VIỆN TRUNG ƯƠNG QUÂN ĐỘI 108
          </div>
          <img
            src="/logo-108future.webp"
            alt="108|Future"
            style={{ width: "100%", height: "auto", objectFit: "contain", borderRadius: 14, background: "#fff", marginTop: "20pt" }}
          />
          <h1 style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.45, textAlign: "center", textWrap: "balance", margin: "20pt 0 0", color: "#0A534D" }}>
            Phương pháp và hệ thống cảnh báo tương tác thuốc và theo dõi tác dụng phụ, tuân thủ điều trị ở người bệnh ung thư
          </h1>
        </div>

        <form
          onSubmit={handleSubmit}
          className="sec-card"
          style={{ padding: 26, display: "flex", flexDirection: "column", gap: 18, marginTop: "20pt" }}
        >
          <div>
            <label className="field-label">Tên đăng nhập</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="username"
              required
            />
          </div>
          <div>
            <label className="field-label">Mật khẩu</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>

          {error && (
            <div style={{ fontSize: 13, color: "var(--red)" }}>{error}</div>
          )}

          <button type="submit" className="addbtn" style={{ justifyContent: "center" }} disabled={loading}>
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>

        <div style={{ textAlign: "center", fontSize: 12.5, color: "var(--ink-soft)", marginTop: "20pt" }}>
          © 2026 Viện Ung thư &amp; Ban CNTT/Bệnh viện TWQĐ 108
        </div>
      </div>
    </div>
  );
}
