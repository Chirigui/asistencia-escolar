"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export default function MaintenancePanel({ onCleared }: { onCleared: () => void }) {
  const [enabled, setEnabled] = useState(false),
    [ready, setReady] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({}),
    [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [countError, setCountError] = useState("");
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    return fetch("/api/maintenance", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success || !Number.isInteger(data.counts?.sessions))
          throw new Error();
        if (controller.signal.aborted) return;
        setEnabled(data.enabled);
        setCounts(data.counts);
        setReady(true);
        setCountError("");
        if (!data.counts.sessions) setConfirmation("");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReady(false);
        setConfirmation("");
        setCountError(
          "No se pudo consultar el recuento. Pulsa Actualizar recuento para reintentar.",
        );
      });
  }, []);
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    document.addEventListener("visibilitychange", visible);
    return () => {
      pending.current?.abort();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  const phrase = confirmation.trim().replace(/\s+/g, " ").toUpperCase();
  const run = async (action: "cache" | "clear") => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, confirmation: phrase }),
      });
      const data = await response.json();
      if (!response.ok || !data.success)
        throw new Error(data.message || "No se pudo completar la operación.");
      // No touch to authentication cookies or unrelated localStorage entries.
      try {
        if ("caches" in window)
          await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
      } catch {
        /* HTTP cache eviction is separately requested via Clear-Site-Data. */
      }
      setConfirmation("");
      setMessage(data.message);
      if (action === "clear") {
        await refresh();
        onCleared();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Error de conexión.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="bg-white border border-rose-200 rounded-2xl p-6 space-y-4"
      aria-labelledby="maintenance-title"
    >
      <h3 id="maintenance-title" className="font-bold">
        Pruebas y limpieza
      </h3>
      <p className="text-sm text-slate-600">
        La caché de este navegador y los datos de Supabase son cosas distintas. Limpiar caché no
        borra asistencias, no cierra tu sesión ni limpia otros dispositivos.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run("cache")}
        className="px-4 py-3 border rounded-xl disabled:opacity-50"
      >
        Limpiar caché de este navegador
      </button>
      <p className="text-sm text-slate-700">
        Sesiones marcadas para borrar: {ready ? counts.sessions : "…"}.
      </p>
      <p className="text-sm text-slate-600">
        Al confirmar se eliminan las sesiones marcadas como prueba y sus registros asociados. Esta
        operación es permanente.
      </p>
      {!enabled && ready && (
        <p className="text-sm text-slate-600">
          El borrado está desactivado en el servidor. Sólo se habilita durante las pruebas.
        </p>
      )}
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={busy}
        className="px-3 py-2 border rounded-xl"
      >
        Actualizar recuento
      </button>
      {countError && <p role="alert">{countError}</p>}
      {ready && counts.sessions === 0 && (
        <p role="status">
          No hay sesiones marcadas como prueba. Para crear una, abre Nueva clase y selecciona
          «Sesión de prueba» antes de guardarla.
        </p>
      )}
      {ready && enabled && counts.sessions > 0 && (
        <>
          <label className="block text-sm">
            Para borrar, escribe <strong>BORRAR SESIONES DE PRUEBA</strong>
            <input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              disabled={!ready || !enabled || busy}
              autoComplete="off"
              className="block w-full border rounded-xl p-3 mt-2"
            />
          </label>
          <button
            type="button"
            disabled={
              busy ||
              !ready ||
              !enabled ||
              !counts.sessions ||
              phrase !== "BORRAR SESIONES DE PRUEBA"
            }
            onClick={() => void run("clear")}
            className="px-4 py-3 bg-rose-700 text-white rounded-xl disabled:opacity-50"
          >
            {busy ? "Procesando…" : "Borrar sesiones de prueba"}
          </button>
        </>
      )}
      {message && (
        <p role="status" className="text-sm p-3 bg-slate-100 rounded-xl">
          {message}
        </p>
      )}
    </section>
  );
}
