// Penampilan persona. Disimpan sebagai indeks supaya ringkas dikirim & mudah divalidasi.

export const SKINS = ['#ffe0c2', '#f6c69a', '#dfa06d', '#bd7a4a', '#8d5432', '#5f3823'];
export const HAIR_COLORS = ['#241b2b', '#4b2a1e', '#8a4a24', '#d9a441', '#e2574c', '#e58fb2', '#3f8fbf', '#d8d5cf'];
export const CLOTHES = ['#e8403a', '#ffc83d', '#1fb8a6', '#3d6fd6', '#f27fa5', '#fff1d6', '#2c2f4a', '#7a4fbf', '#6fae3c', '#e87f2f'];

export const LOOK_PARTS = {
  hair: { label: 'Rambut', options: ['Cepak', 'Bob', 'Panjang', 'Kribo', 'Kuncir', 'Jilbab', 'Mohawk', 'Peci', 'Topi'] },
  hairColor: { label: 'Warna rambut', colors: HAIR_COLORS },
  skin: { label: 'Kulit', colors: SKINS },
  top: { label: 'Atasan', options: ['Kaos', 'Belang', 'Jaket', 'Batik', 'Jersey'] },
  topColor: { label: 'Warna atasan', colors: CLOTHES },
  bottom: { label: 'Bawahan', options: ['Celana', 'Pendek', 'Rok', 'Sarung'] },
  bottomColor: { label: 'Warna bawahan', colors: CLOTHES },
  acc: { label: 'Aksesori', options: ['Polos', 'Kacamata', 'Kacamata hitam', 'Headphone', 'Kumis', 'Bunga', 'Syal', 'Mahkota'] },
};

const size = (part) => (part.options ?? part.colors).length;

export function cleanLook(raw) {
  const look = {};
  for (const [key, part] of Object.entries(LOOK_PARTS)) {
    const v = Number(raw?.[key]);
    look[key] = Number.isInteger(v) && v >= 0 && v < size(part) ? v : 0;
  }
  return look;
}

export function randomLook(rand = Math.random) {
  return Object.fromEntries(Object.entries(LOOK_PARTS).map(([key, part]) => [key, Math.floor(rand() * size(part))]));
}
