function requiredText(value, max, label) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= max, 400, label + '須填寫，最多 ' + max + ' 字。');
  return value.trim();
}

