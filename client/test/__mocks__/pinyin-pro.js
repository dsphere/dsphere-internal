
module.exports = {
  match: (text, pattern) => {
    if (!text || !pattern) return false;
    return text.toLowerCase().includes(pattern.toLowerCase());
  }
};
