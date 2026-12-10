import formatDateToOracle from "../utils/oracleDateFormat.js";

const pad2 = (value) => String(value).padStart(2, "0");

function isValidTimeParts(hours, minutes, seconds) {
  return (
    Number.isInteger(hours) &&
    Number.isInteger(minutes) &&
    Number.isInteger(seconds) &&
    hours >= 0 &&
    hours <= 23 &&
    minutes >= 0 &&
    minutes <= 59 &&
    seconds >= 0 &&
    seconds <= 59
  );
}

export function timeToSeconds(timeStr) {
  if (!timeStr) return 0;
  const [h, m, s] = String(timeStr).split(":").map(Number);
  return (h * 3600) + (m * 60) + (s || 0);
}

export function formatTimeDisplay12h(timeStr) {
  if (!timeStr || timeStr === "--:--" || timeStr === "-" || timeStr === "null") {
    return "--:--";
  }
  const str = String(timeStr).trim();
  if (/am|pm/i.test(str)) return str.toUpperCase();
  const parts = str.split(":");
  if (parts.length >= 2) {
    let h = parseInt(parts[0], 10);
    const m = String(parts[1]).padStart(2, "0");
    if (Number.isNaN(h)) return str;
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${pad2(h)}:${m} ${ampm}`;
  }
  return str;
}

/**
 * Parses a manual punch time string or Date/ISO timestamp into strict "HH:mm:ss".
 */
export function parseManualPunchTime(timeInput) {
  if (timeInput == null || String(timeInput).trim() === "") {
    return { ok: false, error: "Please select a valid punch time." };
  }

  if (typeof timeInput === "string") {
    const trimmed = timeInput.trim();

    const hmsMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (hmsMatch) {
      const hours = parseInt(hmsMatch[1], 10);
      const minutes = parseInt(hmsMatch[2], 10);
      const seconds = hmsMatch[3] != null ? parseInt(hmsMatch[3], 10) : 0;
      if (!isValidTimeParts(hours, minutes, seconds)) {
        return { ok: false, error: "Please select a valid punch time." };
      }
      return { ok: true, time: `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}` };
    }

    const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i);
    if (ampmMatch) {
      let hours = parseInt(ampmMatch[1], 10);
      const minutes = parseInt(ampmMatch[2], 10);
      const seconds = ampmMatch[3] != null ? parseInt(ampmMatch[3], 10) : 0;
      const isPM = ampmMatch[4].toLowerCase() === "pm";
      if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
        return { ok: false, error: "Please select a valid punch time." };
      }
      if (isPM && hours < 12) hours += 12;
      if (!isPM && hours === 12) hours = 0;
      return { ok: true, time: `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}` };
    }
  }

  const formatted = formatDateToOracle(timeInput);
  if (formatted && formatted.includes(" ")) {
    return { ok: true, time: formatted.split(" ")[1] };
  }

  return { ok: false, error: "Please select a valid punch time." };
}

/**
 * Resolves the ATTTIME value for punchIn / punchOut.
 * Self-service punches always use server IST time; authorized manual punches accept a valid time
 * in chronological order after the employee's latest punch today.
 */
export function resolvePunchTime({
  rawTime,
  allowManual = false,
  lastPunch = null,
  actionType = "IN",
  now = new Date(),
} = {}) {
  const istFormatted = formatDateToOracle(now) || "";
  const currentIstTime = istFormatted.split(" ")[1];

  const hasRawTime = rawTime != null && String(rawTime).trim() !== "";
  if (!allowManual || !hasRawTime) {
    return { ok: true, time: currentIstTime };
  }

  const parsed = parseManualPunchTime(rawTime);
  if (!parsed.ok) {
    return { ok: false, statusCode: 400, error: parsed.error };
  }

  let resolvedTime = parsed.time;
  if (lastPunch?.atttime) {
    const manualSecs = timeToSeconds(resolvedTime);
    const lastSecs = timeToSeconds(lastPunch.atttime);
    const sameMinute = Math.floor(manualSecs / 60) === Math.floor(lastSecs / 60);

    if (sameMinute && manualSecs <= lastSecs) {
      const lastSec = lastSecs % 60;
      if (lastSec < 59) {
        resolvedTime = `${resolvedTime.slice(0, 5)}:${pad2(lastSec + 1)}`;
      } else {
        const actionLabel = actionType === "OUT" ? "Punch out" : "Punch in";
        return {
          ok: false,
          statusCode: 400,
          error: `${actionLabel} time must be after ${formatTimeDisplay12h(lastPunch.atttime)}.`,
        };
      }
    } else if (manualSecs < lastSecs) {
      const actionLabel = actionType === "OUT" ? "Punch out" : "Punch in";
      const lastLabel = lastPunch.inout === 1 ? "punch in" : "punch out";
      return {
        ok: false,
        statusCode: 400,
        error: `${actionLabel} time cannot be earlier than last ${lastLabel} (${formatTimeDisplay12h(lastPunch.atttime)}).`,
      };
    }
  }

  return { ok: true, time: resolvedTime };
}
