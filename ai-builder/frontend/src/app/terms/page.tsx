export const metadata = {
  title: 'Terms of Service - Red AI by Xanavi',
  description: 'Terms of Service for Red AI platform',
};

export default function TermsOfService() {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 20px', fontFamily: 'system-ui, sans-serif', color: '#222', lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>Terms of Service</h1>
      <p style={{ color: '#666', marginBottom: 32 }}>Last updated: March 5, 2026</p>

      <p>
        These Terms of Service (&quot;Terms&quot;) govern your use of <strong>Red AI</strong>,
        an AI-powered customer support platform operated by Xanavi LLC (&quot;we&quot;, &quot;our&quot;, or &quot;the Company&quot;)
        at <strong>xanavi-ai.uz</strong>.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>1. Acceptance of Terms</h2>
      <p>
        By accessing or using Red AI, you agree to be bound by these Terms. If you do not agree,
        do not use the platform. You must be at least 18 years old to use our services.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>2. Description of Service</h2>
      <p>
        Red AI provides a web-based dashboard that allows businesses to:
      </p>
      <ul>
        <li>Connect Instagram Business accounts to receive and respond to Direct Messages</li>
        <li>Create and configure AI assistants with custom knowledge bases</li>
        <li>Manage customer conversations through a unified inbox</li>
        <li>Generate AI-suggested responses reviewed by human agents</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>3. Account Responsibilities</h2>
      <ul>
        <li>You are responsible for maintaining the confidentiality of your account credentials</li>
        <li>You are responsible for all activities that occur under your account</li>
        <li>You must provide accurate and complete information during registration</li>
        <li>You must comply with all applicable Meta Platform Terms when using Instagram API features</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>4. Acceptable Use</h2>
      <p>You agree NOT to use Red AI to:</p>
      <ul>
        <li>Send spam, unsolicited messages, or bulk automated outreach</li>
        <li>Harass, threaten, or abuse other users or their customers</li>
        <li>Violate any applicable laws or regulations</li>
        <li>Infringe upon intellectual property rights of others</li>
        <li>Collect or store personal data beyond what is necessary for customer support</li>
        <li>Circumvent Meta&apos;s messaging policies or rate limits</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>5. AI-Generated Content</h2>
      <p>
        Our platform uses AI language models to suggest responses. You acknowledge that:
      </p>
      <ul>
        <li>AI-generated suggestions should be reviewed by a human agent before sending</li>
        <li>You are responsible for all messages sent from your account, including AI-assisted ones</li>
        <li>AI responses may occasionally be inaccurate and require human correction</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>6. Data and Privacy</h2>
      <p>
        Your use of the platform is also governed by our{' '}
        <a href="/privacy" style={{ color: '#0066cc' }}>Privacy Policy</a>.
        By using Red AI, you consent to the collection and use of data as described therein.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>7. Intellectual Property</h2>
      <p>
        Red AI, including its software, design, and documentation, is the property of Xanavi LLC.
        Your uploaded knowledge base documents and bot configurations remain your property.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>8. Service Availability</h2>
      <p>
        We strive to maintain 99.9% uptime but do not guarantee uninterrupted service.
        We are not liable for downtime caused by third-party services (Meta, DigitalOcean, Google Cloud)
        or scheduled maintenance.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>9. Termination</h2>
      <p>
        We may suspend or terminate your account if you violate these Terms.
        You may delete your account at any time from the dashboard settings.
        Upon termination, your data will be deleted in accordance with our Privacy Policy.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>10. Limitation of Liability</h2>
      <p>
        To the maximum extent permitted by law, Xanavi LLC shall not be liable for any
        indirect, incidental, or consequential damages arising from your use of the platform.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>11. Changes to Terms</h2>
      <p>
        We may update these Terms from time to time. We will notify you of material changes
        via email or platform notification. Continued use after changes constitutes acceptance.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>12. Contact</h2>
      <ul style={{ listStyle: 'none', padding: 0 }}>
        <li><strong>Xanavi LLC</strong></li>
        <li>Email: info@xanavi-ai.uz</li>
        <li>Website: https://xanavi-ai.uz</li>
      </ul>

      <div style={{ marginTop: 48, paddingTop: 24, borderTop: '1px solid #eee', color: '#999', fontSize: 14 }}>
        &copy; 2026 Xanavi LLC. All rights reserved.
      </div>
    </div>
  );
}
