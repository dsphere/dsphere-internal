import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';
import { jest } from '@jest/globals';

// Polyfill for environments where TextEncoder/TextDecoder are missing
// Some dependencies used by react-router-dom rely on these globals
// Assign only if not already present to avoid overriding
 
// @ts-ignore
if (!globalThis.TextEncoder) {
   
  // @ts-ignore
  globalThis.TextEncoder = TextEncoder as any;
}
 
// @ts-ignore
if (!globalThis.TextDecoder) {
   
  // @ts-ignore
  globalThis.TextDecoder = TextDecoder as any;
}

// Provide safe defaults for react-router-dom hooks in tests
jest.mock('react-router-dom', () => {
  // Use actual exports and override specific hooks to avoid Router requirement
   
  // @ts-ignore
  const actual = jest.requireActual('react-router-dom') as any;
  return {
    ...actual,
    useNavigate: () => jest.fn(),
    useLocation: () => ({ pathname: '/', search: '', hash: '', state: null, key: 'test' }),
    useSearchParams: () => {
      const params = new URLSearchParams();
      const setParams = jest.fn();
      return [params, setParams] as any;
    },
    useParams: () => ({} as any),
  };
});

// Mock ECharts React component to avoid DOM/Canvas dependency in tests
jest.mock('echarts-for-react', () => ({
  __esModule: true,
  default: () => null,
}));
