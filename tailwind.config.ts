import type { Config } from 'tailwindcss';
import defaultColors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

/**
 * 다크 모드: 색을 화면마다 따로 지정하지 않고, 색 단계(slate-50 … 950 등)를 CSS 변수로 바꿔
 * <html class="dark"> 일 때 변수 값만 바꿉니다. → 기존 화면과 앞으로 만드는 화면이 모두 자동으로 따라감.
 *
 *   - 회색(slate·gray): 밝기를 뒤집음 (50 ↔ 950). 바탕은 어둡게, 글자는 밝게
 *   - 색(브랜드·상태색): 옅은 바탕(50~300)은 같은 색의 어두운 단계로, 글자색(700~950)은 밝은 단계로.
 *     버튼 바탕으로 쓰는 500~700 은 흰 글자가 읽히는 중간 밝기로 유지
 *   - white·black 은 그대로 (흰 글자 버튼 등). 흰 카드 바탕(bg-white)은 globals.css 에서 다크 바탕으로 바꿈
 */

const dongseo = {
  50: '#fdf2f4',
  100: '#fbe6e9',
  200: '#f7d0d6',
  300: '#f0abb6',
  400: '#e4788c',
  500: '#d24a64',
  600: '#b82946',
  700: '#9e1b32', // Main Dongseo Burgundy Red
  800: '#84192d',
  900: '#6f1929',
  950: '#3d0912',
};

type Scale = Record<string, string>;
const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;

const NEUTRALS: Record<string, Scale> = { slate: defaultColors.slate, gray: defaultColors.gray };
const HUES: Record<string, Scale> = {
  dongseo,
  red: defaultColors.red,
  rose: defaultColors.rose,
  orange: defaultColors.orange,
  amber: defaultColors.amber,
  yellow: defaultColors.yellow,
  emerald: defaultColors.emerald,
  green: defaultColors.green,
  teal: defaultColors.teal,
  sky: defaultColors.sky,
  blue: defaultColors.blue,
  indigo: defaultColors.indigo,
  purple: defaultColors.purple,
  pink: defaultColors.pink,
};

/** 다크 모드에서 각 단계가 가져올 원래 단계 */
// 50 은 페이지 바탕(가장 어둡게), 100 부터는 카드(900) 위에서 구분되도록 한 단계씩 밝게
const NEUTRAL_DARK: Record<string, string> = {
  50: '950', 100: '800', 200: '700', 300: '600', 400: '500', 500: '400', 600: '300', 700: '200', 800: '100', 900: '50', 950: '50',
};
const HUE_DARK: Record<string, string> = {
  50: '950', 100: '900', 200: '800', 300: '700', 400: '400', 500: '500', 600: '500', 700: '500', 800: '300', 900: '200', 950: '100',
};
// 브랜드색 700·800 은 주 버튼 바탕 + 강조 글자로 함께 쓰여서 흰 글자와 어두운 바탕 모두에서 읽히는 단계로
// 800 은 버튼 hover 바탕과 강조 글자에 함께 쓰여 글자가 읽히는 밝은 단계로. 900·950 은 어두운 바탕용으로 유지
const DONGSEO_DARK: Record<string, string> = { ...HUE_DARK, 700: '500', 800: '400', 900: '800', 950: '900' };

const hexToRgb = (hex: string) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
};

const themed: Record<string, Scale> = {};
const lightVars: Record<string, string> = {};
const darkVars: Record<string, string> = {};
for (const [name, scale] of Object.entries({ ...NEUTRALS, ...HUES })) {
  const darkMap = name === 'dongseo' ? DONGSEO_DARK : name in NEUTRALS ? NEUTRAL_DARK : HUE_DARK;
  themed[name] = {};
  for (const s of SHADES) {
    const v = `--c-${name}-${s}`;
    themed[name][s] = `rgb(var(${v}) / <alpha-value>)`;
    lightVars[v] = hexToRgb(scale[s]);
    darkVars[v] = hexToRgb(scale[darkMap[s]]);
  }
}

const config: Config = {
  darkMode: 'class',
  content: ['./src/pages/**/*.{js,ts,jsx,tsx,mdx}', './src/components/**/*.{js,ts,jsx,tsx,mdx}', './src/app/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ...themed,
        // 테마와 상관없이 고정된 색 (다크 모드에서도 진하게 유지할 토스트 등)
        ink: '#0f172a',
        surface: 'rgb(var(--surface) / <alpha-value>)',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ':root': { ...lightVars, '--surface': '255 255 255' },
        '.dark': { ...darkVars, '--surface': '15 23 42', colorScheme: 'dark' },
      });
    }),
  ],
};
export default config;
