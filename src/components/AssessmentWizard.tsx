'use client';

import { useEffect, useMemo, useState } from 'react';
import { seedFunctionAssumptions, computeAssessment } from '@/lib/calc';
import { DEFAULT_PARAMETERS } from '@/data/model';
import type { CompanyInput, FunctionAssumption, Parameters, SavedCompany } from '@/lib/types';
import Stepper from '@/components/Stepper';
import CompanyStep from '@/components/CompanyStep';
import ResearchStep from '@/components/ResearchStep';
import FteMappingStep from '@/components/FteMappingStep';
import ResultsStep from '@/components/ResultsStep';
import { publishAssessment } from '@/lib/assistantStore';
import type { AssessmentData } from '@/lib/portal/types';

const EMPTY_INPUT: CompanyInput = {
  companyName: '',
  revenueEur: 0,
  profitEur: 0,
  totalFte: 0,
  avgRevenuePerFte: 0,
  industryL1: '',
  industrySegment: '',
  avgLoadedCostPerFte: 0,
  researched: false,
};

type Step = 0 | 1 | 2 | 3;

export default function AssessmentWizard({ onComplete, saving }: { onComplete: (data: AssessmentData) => Promise<void>; saving: boolean }) {
  const [step, setStep] = useState<Step>(0);
  const [input, setInput] = useState<CompanyInput>(EMPTY_INPUT);
  /** The company with saved research picked from the suggestions, if any. */
  const [savedPick, setSavedPick] = useState<SavedCompany | null>(null);
  const [assumptions, setAssumptions] = useState<FunctionAssumption[]>([]);
  const [parameters, setParameters] = useState<Parameters>(DEFAULT_PARAMETERS);

  // The assistant sidebar answers questions about the assessment on screen.
  useEffect(() => {
    publishAssessment({ step, input, assumptions, parameters });
  }, [step, input, assumptions, parameters]);
  useEffect(() => () => publishAssessment(null), []);

  const result = useMemo(() => {
    if (step < 3 || assumptions.length === 0) return null;
    return computeAssessment(input, assumptions, parameters);
  }, [step, input, assumptions, parameters]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="print-hide border-b border-slate-200 bg-white">
        <Stepper current={step} />
      </div>

      <main className="flex-1 px-4 py-8">
        {step === 0 && (
          <CompanyStep
            initialName={input.companyName}
            initialPick={savedPick}
            onNext={(name, pick) => {
              // Another company, or a saved one picked from the suggestions, starts a new profile.
              if (name !== input.companyName || pick !== savedPick) setInput({ ...EMPTY_INPUT, companyName: name });
              setSavedPick(pick);
              setStep(1);
            }}
          />
        )}

        {step === 1 && (
          <ResearchStep
            input={input}
            savedPick={savedPick}
            onBack={() => setStep(0)}
            onNext={(updated) => {
              setInput(updated);
              setAssumptions(seedFunctionAssumptions(updated));
              setStep(2);
            }}
          />
        )}

        {step === 2 && (
          <FteMappingStep
            assumptions={assumptions}
            parameters={parameters}
            totalFte={input.totalFte || assumptions.reduce((a, f) => a + f.fteCount, 0)}
            onBack={() => setStep(1)}
            onNext={(rows, params) => {
              setAssumptions(rows);
              setParameters(params);
              setStep(3);
            }}
          />
        )}

        {step === 3 && result && (
          <ResultsStep
            input={input}
            result={result}
            onSave={() => void onComplete({ input, assumptions, parameters })}
            saving={saving}
            onBack={() => setStep(2)}
            onRestart={() => {
              setInput(EMPTY_INPUT);
              setSavedPick(null);
              setAssumptions([]);
              setParameters(DEFAULT_PARAMETERS);
              setStep(0);
            }}
          />
        )}
      </main>
    </div>
  );
}
