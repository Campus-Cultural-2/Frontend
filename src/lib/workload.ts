// A carga horária do certificado é guardada em minutos (90 = 1h30) e digitada
// no formato HH:MM.

// 99h59: o maior valor que cabe em HH:MM, o mesmo limite da API.
export const MAX_WORKLOAD_MINUTES = 99 * 60 + 59;

export const WORKLOAD_INPUT_ERROR = 'Informe a carga horária no formato HH:MM (ex.: 01:30).';

// Máscara do campo: só os dígitos contam e o ":" é posto sozinho antes dos dois
// últimos. "2" e "20" são horas; "130" vira "1:30"; "1230" vira "12:30".
// Montar sempre a partir dos dígitos evita perder o 4º número depois que o ":"
// já apareceu no texto.
export function maskWorkloadInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, -2)}:${digits.slice(-2)}`;
}

// Converte o texto do campo em minutos. Nulo quando está vazio ou inválido.
export function parseWorkloadInput(text: string): number | null {
  const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  if (minutes > 59) return null;
  const total = Number(match[1]) * 60 + minutes;
  return total >= 1 && total <= MAX_WORKLOAD_MINUTES ? total : null;
}

// Minutos no formato do campo: 90 -> "01:30".
export function minutesToWorkloadInput(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

// Texto para exibir: 120 -> "2 horas", 90 -> "1h30", 45 -> "45 minutos".
export function formatWorkload(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`;
  if (minutes === 0) return `${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  return `${hours}h${String(minutes).padStart(2, '0')}`;
}
