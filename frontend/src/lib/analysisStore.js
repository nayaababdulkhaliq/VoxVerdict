// Holds the latest analysis in memory so the Result page can show it after navigation.
let current = null;

export function setAnalysis(data) {
  if (current?.audioUrl && current.audioUrl !== data?.audioUrl) URL.revokeObjectURL(current.audioUrl);
  current = data;
}

export const getAnalysis = () => current;
export const clearAnalysis = () => setAnalysis(null);