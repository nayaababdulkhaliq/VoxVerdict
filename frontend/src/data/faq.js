export const categories = ["All", "Basics", "Audio", "Results", "Privacy"];

export const faqs = [
  { cat: "Basics", q: "What is VoxVerdict?", a: "VoxVerdict is a research prototype that checks whether a voice recording is genuine or AI-generated. It was built as a final year project and is trained on Urdu speech." },
  { cat: "Basics", q: "Do I need an account?", a: "No. You can analyse audio as a guest. An account lets you save a history of your past verdicts." },
  { cat: "Basics", q: "Which languages does it support?", a: "Urdu. The model was trained and tested on Urdu speech, so results for other languages have not been validated and may be less reliable." },
  { cat: "Basics", q: "Is there a mobile app?", a: "Not yet. The website works well on phones, and a dedicated app is planned." },
  { cat: "Audio", q: "What audio formats can I upload?", a: "WAV, MP3, FLAC, OGG and M4A files up to 25 MB. You can also record directly in your browser." },
  { cat: "Audio", q: "How long should the clip be?", a: "At least one second. The model analyses a 4-second window, so a clean clip of a few seconds works best." },
  { cat: "Audio", q: "What makes a good recording?", a: "One speaker, little background noise and no heavy compression. Noisy or low-quality audio can reduce reliability." },
  { cat: "Results", q: "How accurate is VoxVerdict?", a: "It depends on the audio and on how the voice was generated. The Technology page shows our evaluation results, including where the model struggles." },
  { cat: "Results", q: "What does the confidence score mean?", a: "It shows how strongly the model leans towards its verdict. Scores are calibrated, but they are guidance, not a guarantee." },
  { cat: "Results", q: "Why was a real voice flagged as AI-generated?", a: "False alarms can happen, especially with noise, heavy compression, very short clips or unusual recording conditions. Try a cleaner, longer recording." },
  { cat: "Results", q: "Can it detect every AI voice?", a: "No. A voice made by a system the model has never seen can slip through, and the technology keeps evolving." },
  { cat: "Results", q: "Can I use a result as legal evidence?", a: "No. VoxVerdict is decision support for a research project, not forensic proof." },
  { cat: "Privacy", q: "Is my audio stored?", a: "No. Your audio is sent to our server only to produce the verdict and is then discarded." },
  { cat: "Privacy", q: "What is saved to my history?", a: "If you are signed in: the file name, the verdict, the confidence score and the date. Never the audio itself. You can delete any entry at any time." },
  { cat: "Privacy", q: "Do you use my audio to train the model?", a: "No." },
];