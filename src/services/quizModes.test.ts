import { describe, expect, it } from 'vitest';
import { recommendMode } from './quizModes';

describe('quiz mode recommendations', () => {
  it('recommends remedial mode only for formal assessment categories', () => {
    expect(recommendMode({ assessment: 'ASTS Gasal', isRemedialQuiz: true })).toBe('remedial');
    expect(recommendMode({ assessment: 'Nilai Harian', isRemedialQuiz: true })).toBe('kelas');
  });
});
