/** Lê em voz alta com a voz do próprio aparelho. Devolve false se não houver esse recurso. */
export function speak(text: string, onEnd?: () => void): boolean {
  if (!("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "pt-BR";
  utterance.rate = 0.95;
  utterance.onend = utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
  return true;
}

export const stopSpeaking = () => window.speechSynthesis?.cancel();
