function requiredText(value, max, label) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= max, 400, msg('common.label_required_up_max_characters', { label, max }));
  return value.trim();
}

