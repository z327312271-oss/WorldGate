// Compare JSON trees without creating a sorted clone or full serialized text.
// Keys may be reordered. Array order and nested revisions matter by default.
function omitted(value: unknown) {
  return value === undefined || typeof value === "function" || typeof value === "symbol";
}

function jsonNull(value: unknown) {
  return value === null || omitted(value) || (typeof value === "number" && !Number.isFinite(value));
}

export function sameJsonContent(left: unknown, right: unknown, ignoreDates = false): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") {
    // Arrays keep empty/undefined slots as null. Object fields are filtered below.
    return jsonNull(left) && jsonNull(right);
  }
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false;
    for (let index = 0; index < left.length; index++) {
      if (!sameJsonContent(left[index], right[index], ignoreDates)) return false;
    }
    return true;
  }
  if (Array.isArray(right)) return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  let count = 0;
  for (const key of Object.keys(a)) {
    if ((ignoreDates && key === "updatedAt") || omitted(a[key])) continue;
    if (!Object.prototype.propertyIsEnumerable.call(b, key) || omitted(b[key]) || !sameJsonContent(a[key], b[key], ignoreDates)) return false;
    count++;
  }
  for (const key of Object.keys(b)) {
    if ((!ignoreDates || key !== "updatedAt") && !omitted(b[key])) count--;
  }
  return count === 0;
}
