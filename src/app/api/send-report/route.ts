import { NextRequest, NextResponse } from 'next/server';
import { gmailConfigured, sendGmail } from '@/lib/gmail';
import { generateReportPdf } from '@/lib/pdf';
import { reportFilename } from '@/lib/reportFile';
import type { AssessmentResult, CompanyInput } from '@/lib/types';
import { apiError, requireUser, sameOrigin } from '@/lib/portal/security';
import { assertSupportedCompanySource } from '@/lib/portal/assessments';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The company name is typed by whoever calls this, so it goes into the email as text, never as markup. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export async function POST(req: NextRequest) {
  try { sameOrigin(req); requireUser(req, true); } catch (error) { return apiError(error); }
  const body = (await req.json().catch(() => null)) as
    | { email?: unknown; consent?: unknown; input?: CompanyInput; result?: AssessmentResult }
    | null;

  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const consent = Boolean(body?.consent);

  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
  }
  if (!body?.input || !body?.result) {
    return NextResponse.json({ error: 'Missing "input" or "result".' }, { status: 400 });
  }

  try { assertSupportedCompanySource(body.input); } catch (error) { return apiError(error); }

  if (!gmailConfigured()) {
    return NextResponse.json(
      {
        error:
          'Email delivery isn’t configured yet — set GMAIL_USER and GMAIL_APP_PASSWORD to enable it.',
      },
      { status: 501 },
    );
  }

  const companyName = String(body.input.companyName ?? '');

  try {
    const pdfBytes = await generateReportPdf({ origin: req.nextUrl.origin, input: body.input, result: body.result });

    await sendGmail({
      to: email,
      subject: `Your AI Opportunity Assessment — ${companyName}`,
      html: `<p>Thanks for requesting the AI Opportunity Assessment for <strong>${escapeHtml(companyName)}</strong>.</p><p>Your PDF is attached.</p>${
        consent
          ? '<p style="color:#64748b;font-size:12px;">You agreed to be contacted by NDI and Pioneers.</p>'
          : ''
      }`,
      attachment: {
        filename: reportFilename(companyName),
        mimeType: 'application/pdf',
        content: pdfBytes,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to send the email.' },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
