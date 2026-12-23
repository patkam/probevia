export const products = [
  {
    id: "a1",
    name: { th: "หูฟังไร้สาย รุ่น A1", en: "Wireless headphones A1" },
    detail: { th: "แบตเตอรี่ใช้ได้ 30 ชั่วโมง", en: "30 hours of battery life" },
    price: 1290,
  },
  {
    id: "b2",
    name: { th: "หูฟังครอบหู รุ่น B2", en: "Over-ear headphones B2" },
    detail: { th: "ตัดเสียงรบกวนรอบตัว", en: "Blocks the noise around you" },
    price: 2490,
  },
  {
    id: "usb-c",
    name: { th: "สายชาร์จ USB-C", en: "USB-C charging cable" },
    detail: { th: "ยาว 2 เมตร", en: "2 metres long" },
    price: 199,
  },
  {
    id: "speaker",
    name: { th: "ลำโพงพกพา", en: "Portable speaker" },
    detail: { th: "กันน้ำ", en: "Waterproof" },
    price: 890,
    soldOut: true,
  },
];

export const findProduct = (id) => products.find((item) => item.id === id);

export const inLanguage = ({ id, name, detail, price }, language) => ({
  id,
  name: name[language],
  detail: detail[language],
  price,
});

export function searchProducts({ query, maxPrice, language }) {
  return products
    .map((item) => inLanguage(item, language))
    .filter(
      ({ name, price }) =>
        name.toLowerCase().includes(query.toLowerCase()) && price <= maxPrice,
    );
}

export const productsCsv = () =>
  ["name,price", ...products.map(({ name, price }) => `${name.th},${price}`)]
    .join("\n")
    .concat("\n");
