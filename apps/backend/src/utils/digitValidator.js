// Validate max degit Validator
export default function digitValidator(value, max = 11) {
  if (!isFinite(value)) return value;
  const digits = String(value).replace(/\D/g, "");
  if (digits.length < 9) {
    return value;
  }
  if (digits.length > max) {
    return true;
  }
  return false;
}

export const digitSlicer = (value, count=10 , max=11) => {
   const digits = String(value).replace(/\D/g, "");

    if (digits.length < 9) {
    return value;
   }

    if (digits.length > max) {
    return value;
   }

  if (!isFinite(count) || !isFinite(value)) {
    return 0;
  } else {
    return String(value).slice(0, count);
  }
};
