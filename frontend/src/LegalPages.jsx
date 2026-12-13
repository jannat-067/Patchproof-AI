import Footer from './Footer'
import Navbar from './Navbar'

function PolicySection({ title, children }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="space-y-3 text-sm leading-6 text-zinc-400">{children}</div>
    </section>
  )
}

function LegalPageLayout({
  page,
  title,
  description,
  user,
  onNavigate,
  onSignOut,
  children,
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#090b10] text-zinc-200">
      <Navbar
        page={page}
        onNavigate={onNavigate}
        user={user}
        onSignOut={onSignOut}
      />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 lg:px-8">
        <header className="mb-8 border-b border-zinc-800 pb-6">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-cyan-300">
            TASync · Hackathon prototype
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-6 text-zinc-400">{description}</p>
          <p className="mt-3 text-xs text-zinc-600">
            Last updated: December 13, 2026
          </p>
        </header>
        <div className="space-y-8">{children}</div>
        <p className="mt-10 rounded-lg border border-amber-800/50 bg-amber-950/20 p-4 text-xs leading-5 text-amber-200">
          These are plain-language disclosures for an early-stage hackathon
          demo, not jurisdiction-specific legal advice. They should be reviewed
          and updated before broader or production use.
        </p>
      </main>
      <Footer />
    </div>
  )
}

export function PrivacyPage(props) {
  return (
    <LegalPageLayout
      {...props}
      page="privacy"
      title="Privacy Notice"
      description="What PatchProof AI handles when you use this demo."
    >
      <PolicySection title="Information this demo handles">
        <p>
          When you create an account, the service handles your name, username,
          email address, a password hash, and session information. Do not send
          us your password in support messages.
        </p>
        <p>
          When you use project or editor features, the service may handle ZIP
          files, source code, tracebacks, code explanations, proposed patches,
          and verification results that you submit or request.
        </p>
      </PolicySection>

      <PolicySection title="How submitted code is processed">
        <p>
          The backend and database are hosted by Render; the frontend is hosted
          by Vercel. When configured and used, Gemini receives the traceback
          and relevant source context to provide analysis or explanations.
          BoxLite Cloud may receive code or a project copy when you request
          Python execution or sandbox verification.
        </p>
        <p>
          Those providers process data under their own terms and privacy
          practices. Do not upload secrets, personal information, or code you
          are not authorized to share.
        </p>
      </PolicySection>

      <PolicySection title="Browser storage and cookies">
        <p>
          PatchProof AI uses browser local storage for your sign-in token,
          editor drafts, and a recent-project index. This prototype does not
          intentionally set authentication or analytics cookies. Clearing
          browser storage can sign you out and remove local drafts, but it does
          not delete server-side account or history records.
        </p>
      </PolicySection>

      <PolicySection title="Storage and retention">
        <p>
          Account, session, and analysis records may be stored in the
          deployment database. The current Render free database can expire
          after 30 days. Uploaded project files are held in temporary storage
          and may disappear when the service restarts or spins down. This demo
          does not currently provide an in-app account or server-data deletion
          feature.
        </p>
      </PolicySection>

      <PolicySection title="Your choices">
        <p>
          You can stop using the demo and clear its browser storage from your
          browser settings. This only removes local browser data; it does not
          erase information already stored by the backend or providers.
        </p>
      </PolicySection>
    </LegalPageLayout>
  )
}

export function TermsPage(props) {
  return (
    <LegalPageLayout
      {...props}
      page="terms"
      title="Terms of Use"
      description="Basic terms for using the PatchProof AI hackathon demo."
    >
      <PolicySection title="Prototype service">
        <p>
          PatchProof AI is an early-stage demonstration, not a production
          service. It may be changed, interrupted, or unavailable without
          notice. Mock analysis and sandbox results are demonstrations only;
          they do not represent real AI analysis or test execution.
        </p>
      </PolicySection>

      <PolicySection title="Only submit code you may share">
        <p>
          Submit code only if you own it or have permission to use it. You are
          responsible for removing credentials, secrets, personal information,
          and confidential material before uploading or requesting an
          explanation.
        </p>
        <p>
          You keep your rights to submitted code. You allow the demo and its
          configured providers to process and share the necessary content to
          provide the analysis, explanation, execution, or verification feature
          you request. Provider handling and retention are governed by their
          own terms and privacy practices.
        </p>
        <p>
          The PatchProof AI source code is licensed under MIT. That software
          license does not apply to code you submit.
        </p>
      </PolicySection>

      <PolicySection title="Review results yourself">
        <p>
          AI-generated explanations and patches may be incomplete, incorrect,
          or unsuitable. Verification may use mock results when a provider is
          unavailable or not configured. Review all output and run your own
          checks before relying on or applying a change.
        </p>
        <p>
          Patch approval affects a temporary extracted project copy in this
          prototype; it does not modify your original ZIP on your device.
        </p>
      </PolicySection>

      <PolicySection title="Third-party services and availability">
        <p>
          Features may depend on Render, Vercel, Gemini, and BoxLite Cloud.
          Their own terms and availability apply. The demo does not promise
          persistent file storage, backups, uninterrupted access, or a
          particular analysis result.
        </p>
      </PolicySection>

      <PolicySection title="Acceptable use">
        <p>
          Use the demo only for lawful, authorized testing and evaluation. Do
          not attempt to disrupt the service, access another user’s account or
          project, or use the service to process code without the owner’s
          permission.
        </p>
      </PolicySection>

      <PolicySection title="No warranty">
        <p>
          The demo is provided “as is” and “as available,” without warranties
          to the extent permitted by applicable law. You are responsible for
          deciding whether any result is safe and appropriate for your use.
        </p>
      </PolicySection>
    </LegalPageLayout>
  )
}
