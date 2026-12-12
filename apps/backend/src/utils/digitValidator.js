// Validate max degit Validator
export default function digitValidator(value, max = 11) {
  if (!isFinite(value)) return false;
  const digits = String(value).replace(/\D/g, "");
  if (digits.length > max) {
    return true;
  }
  return false;
}

export const digitSlicer = (value, count=10) => {
  if (!isFinite(count) || !isFinite(value)) {
    return 0;
  } else {
    return String(value).slice(0, count);
  }
};
