import { describe, expect, it } from 'vitest';
import {
  getCalculatorDatasetQuizId,
  getDatasetShortKey,
  isFormalCalculatorAssessment,
} from './calculatorMasterStore';

describe('quiz calculator dataset keys', () => {
  it.each(['Latihan Soal', 'Kuis', 'Nilai Harian'] as const)(
    'keeps %s scores in a distinct dataset per quiz',
    (assessment) => {
      const firstQuizId = getCalculatorDatasetQuizId(assessment, 'quiz-101');
      const secondQuizId = getCalculatorDatasetQuizId(assessment, 'quiz-202');

      expect(getDatasetShortKey('Kelas 8A', 'Koding', assessment, firstQuizId)).not.toBe(
        getDatasetShortKey('Kelas 8A', 'Koding', assessment, secondQuizId)
      );
    }
  );

  it('keeps formal assessment datasets in their existing shared bucket', () => {
    expect(getCalculatorDatasetQuizId('ASTS Genap', 'quiz-101')).toBeUndefined();
    expect(isFormalCalculatorAssessment('ASTS Genap')).toBe(true);
    expect(getDatasetShortKey('Kelas 8A', 'Koding', 'ASTS Genap')).toBe(
      getDatasetShortKey(
        'Kelas 8A',
        'Koding',
        'ASTS Genap',
        getCalculatorDatasetQuizId('ASTS Genap', 'quiz-101')
      )
    );
  });

  it.each(['Latihan Soal', 'Kuis', 'Nilai Harian'] as const)(
    'does not allow %s to be marked remedial',
    (assessment) => {
      expect(isFormalCalculatorAssessment(assessment)).toBe(false);
    }
  );
});
