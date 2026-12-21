function indiaDatetimeInput(epochMs) {
  const indiaTime = new Date(epochMs + 330 * 60 * 1000).toISOString();
  // Chromium normalizes datetime-local values ending in zero seconds to minute precision.
  return indiaTime.slice(0,19).replace(/:00$/, "");
}

module.exports = {indiaDatetimeInput};
