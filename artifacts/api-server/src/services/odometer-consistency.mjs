function finiteKm(value) {
  const km = Number(value);
  return Number.isFinite(km) && km >= 0 && km <= 2_000_000 ? Math.round(km) : null;
}

function dayCount(previousAt, nextAt) {
  if (!previousAt || !nextAt) return null;
  const start = new Date(previousAt).getTime();
  const end = new Date(nextAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil(Math.abs(end - start) / 86_400_000));
}

export function maxPlausibleIncreaseKm(previousAt, nextAt) {
  const days = dayCount(previousAt, nextAt);
  if (days == null) return 10_000;
  return Math.max(2_000, days * 1_000);
}

export function checkOdometerConsistency({
  previousKm,
  nextKm,
  previousAt = null,
  nextAt = null,
} = {}) {
  const next = finiteKm(nextKm);
  if (next == null) {
    return { ok: false, error: "قراءة العداد غير صحيحة." };
  }

  const previous = finiteKm(previousKm);
  if (previous == null || previous <= 0) {
    return { ok: true, km: next };
  }

  const previousText = previous.toLocaleString("en-US");
  const nextText = next.toLocaleString("en-US");

  if (next < previous) {
    return {
      ok: false,
      error: `قراءة العداد غلط. آخر قراءة مسجلة ${previousText} كم، والقراءة الجديدة ${nextText} كم أقل منها. راجع الرقم عشان القراءات والتحليلات تبقى صحيحة.`,
    };
  }

  const increase = next - previous;
  const allowed = maxPlausibleIncreaseKm(previousAt, nextAt);
  if (increase > allowed) {
    return {
      ok: false,
      error: `قراءة العداد غلط. آخر قراءة مسجلة ${previousText} كم، والقراءة الجديدة ${nextText} كم. الفرق كبير وما يتوافق مع الممشى السابق. راجع الرقم عشان القراءات والتحليلات تبقى صحيحة.`,
    };
  }

  return { ok: true, km: next };
}

export function findOdometerConflicts(readings = []) {
  const rows = (readings || [])
    .map((row) => ({
      km: finiteKm(row?.km ?? row?.odometerKm ?? row?.doneAtKm),
      at: row?.at || row?.filledAt || row?.doneAt || row?.recordedAt || null,
      source: row?.source || "reading",
    }))
    .filter((row) => row.km != null)
    .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));

  const conflicts = [];
  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1];
    const next = rows[index];
    const checked = checkOdometerConsistency({
      previousKm: previous.km,
      nextKm: next.km,
      previousAt: previous.at,
      nextAt: next.at,
    });
    if (!checked.ok) {
      conflicts.push({
        previousKm: previous.km,
        nextKm: next.km,
        previousSource: previous.source,
        nextSource: next.source,
        error: checked.error,
      });
    }
  }
  return conflicts;
}
