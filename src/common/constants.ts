export const CATEGORIES = [
  { key: 'DESIGN', label: '디자인' },
  { key: 'DEVELOPMENT', label: '개발' },
  { key: 'VIDEO', label: '영상·사진' },
  { key: 'MARKETING', label: '마케팅' },
  { key: 'WRITING', label: '글쓰기' },
  { key: 'TRANSLATION', label: '번역·통역' },
  { key: 'ETC', label: '기타' },
] as const;

export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as string[];
