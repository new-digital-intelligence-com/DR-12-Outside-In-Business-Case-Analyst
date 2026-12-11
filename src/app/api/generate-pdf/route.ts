import { NextRequest, NextResponse } from 'next/server';
import { generateReportPdf } from '@/lib/pdf';
import { attachmentDisposition, reportFilename } from '@/lib/reportFile';
import type { AssessmentResult, CompanyInput } from '@/lib/types';
import { apiError, requireUser, sameOrigin } from '@/lib/portal/security';
import { assertSupportedCompanySource } from '@/lib/portal/assessments';

export async function POST(req: NextRequest) {
  try { sameOrigin(req); requireUser(req, true); } catch (error) { return apiError(error); }
  const body = (await req.json().catch(() => null)) as
    | { input?: CompanyInput; result?: AssessmentResult }
    | null;

  if (!body?.input || !body?.result) {
    return NextResponse.json({ error: 'Missing "input" or "result".' }, { status: 400 });
  }

  try { assertSupportedCompanySource(body.input); } catch (error) { return apiError(error); }

  try {
    const pdfBytes = await generateReportPdf({
      origin: req.nextUrl.origin,
      input: body.input,
      result: body.result,
    });
    return new NextResponse(pdfBytes as unknown as BodyInit, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': attachmentDisposition(reportFilename(body.input.companyName)),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate the PDF.' },
      { status: 502 },
    );
  }
}
