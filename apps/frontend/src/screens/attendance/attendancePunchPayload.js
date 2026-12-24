import { formatDateTimeInIST } from '../../utils/istDateUtils';

const pad2 = (value) => String(value).padStart(2, '0');

/**
 * Formats a Date or time string ("HH:mm", "HH:mm:ss", "hh:mm AM/PM") to "HH:mm:ss".
 */
export const formatPunchTime24 = (punchTime) => {
  if (punchTime == null || String(punchTime).trim() === '') return undefined;

  if (punchTime instanceof Date) {
    if (Number.isNaN(punchTime.getTime())) return undefined;
    return formatDateTimeInIST(punchTime)?.slice(11, 19);
  }

  const trimmed = String(punchTime).trim();
  const hmsMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (hmsMatch) {
    const hours = parseInt(hmsMatch[1], 10);
    const minutes = parseInt(hmsMatch[2], 10);
    const seconds = hmsMatch[3] != null ? parseInt(hmsMatch[3], 10) : 0;
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59 && seconds >= 0 && seconds <= 59) {
      return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
    }
    return undefined;
  }

  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const seconds = ampmMatch[3] != null ? parseInt(ampmMatch[3], 10) : 0;
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) {
      return undefined;
    }
    const isPM = ampmMatch[4].toLowerCase() === 'pm';
    if (isPM && hours < 12) hours += 12;
    if (!isPM && hours === 12) hours = 0;
    return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  }

  return undefined;
};

export const buildSelfAttendancePunchPayload = (user) => ({
  empname: user?.EMPNAME || user?.userName, HREMPLOYMASTID : user?.HREMPLOYMASTID ,  level : user?.level , self : true
});

export const buildEmployeeAttendancePunchPayload = ({ idcard, compcode, empname, punchTime , currentUser }) => {
  const formattedTime = formatPunchTime24(punchTime);
  return {
    idcard,
    compcode,
    empname,
    HREMPLOYMASTID : null,
     level : currentUser?.level,
    manual: true,
    self : false,
    ...(formattedTime ? { atttime: formattedTime } : {}),
  };
};
