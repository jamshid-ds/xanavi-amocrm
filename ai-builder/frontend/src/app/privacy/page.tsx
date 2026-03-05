export const metadata = {
  title: 'Privacy Policy - Red AI by Xanavi',
  description: 'Privacy Policy for Red AI platform',
};

export default function PrivacyPolicy() {
  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '40px 20px', fontFamily: 'system-ui, sans-serif', color: '#222', lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>Privacy Policy</h1>
      <p style={{ color: '#666', marginBottom: 32 }}>Last updated: March 5, 2026</p>

      <p>
        This Privacy Policy describes how <strong>Red AI</strong> (&quot;we&quot;, &quot;our&quot;, or &quot;the Platform&quot;),
        operated by Xanavi LLC, collects, uses, and protects information when you use our AI-powered
        customer support platform at <strong>xanavi-ai.uz</strong>.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>1. Information We Collect</h2>
      <p>When you connect your Instagram Business account to our platform, we access:</p>
      <ul>
        <li><strong>Account metadata:</strong> Instagram Business account username, account ID, and profile picture (via <code>instagram_business_basic</code> permission)</li>
        <li><strong>Direct Messages:</strong> Messages sent to your Instagram Business account by your customers (via <code>instagram_business_manage_messages</code> permission)</li>
        <li><strong>Sender information:</strong> Username and account ID of customers who message your business</li>
      </ul>
      <p>We also collect:</p>
      <ul>
        <li><strong>Account credentials:</strong> Email and password you use to log into our platform</li>
        <li><strong>Bot configuration:</strong> AI assistant settings, system prompts, and uploaded knowledge base documents</li>
        <li><strong>Conversation logs:</strong> Message history between your business and customers for conversation continuity</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>2. How We Use Information</h2>
      <ul>
        <li>To receive and display incoming Instagram Direct Messages in your dashboard</li>
        <li>To generate AI-suggested responses for human agent review and approval</li>
        <li>To send agent-approved replies back to customers via Instagram DM</li>
        <li>To maintain conversation context and history for customer support quality</li>
        <li>To display connected account information in your dashboard</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>3. Data Storage and Security</h2>
      <p>
        Your data is stored on secure servers hosted by DigitalOcean (United States/Europe).
        We use industry-standard encryption for data in transit (TLS/SSL) and at rest.
        Access to data is restricted to authorized personnel only.
      </p>
      <p>
        <strong>Media files:</strong> Images and media received via Instagram CDN URLs are displayed
        inline in the dashboard but are <strong>NOT cached or stored</strong> on our servers. CDN URLs
        expire naturally per Meta&apos;s policies.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>4. Third-Party Service Providers</h2>
      <p>We use the following third-party services to operate our platform:</p>
      <ul>
        <li><strong>DigitalOcean</strong> — Cloud hosting and database services (United States)</li>
        <li><strong>Google Cloud (Gemini API)</strong> — AI language model for generating response suggestions (United States)</li>
        <li><strong>Meta Platforms (Instagram Graph API)</strong> — Message delivery and account connectivity</li>
      </ul>
      <p>We do not sell, rent, or share your personal data with any other third parties.</p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>5. Data Retention</h2>
      <p>
        We retain conversation data for as long as your account is active and for up to
        30 days after account deletion. Bot configurations and knowledge base documents
        are deleted immediately upon your request.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>6. Your Rights</h2>
      <p>You have the right to:</p>
      <ul>
        <li><strong>Access</strong> your personal data stored on our platform</li>
        <li><strong>Correct</strong> inaccurate data in your account settings</li>
        <li><strong>Delete</strong> your account and all associated data</li>
        <li><strong>Export</strong> your conversation history</li>
        <li><strong>Disconnect</strong> your Instagram account at any time from the dashboard</li>
      </ul>
      <p>To exercise any of these rights, contact us at <strong>info@xanavi-ai.uz</strong>.</p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>7. Data Deletion</h2>
      <p>
        You can request deletion of your data at any time by:
      </p>
      <ul>
        <li>Disconnecting your Instagram account from the dashboard (removes all Instagram-related data)</li>
        <li>Deleting your account from Settings (removes all data)</li>
        <li>Contacting us at <strong>info@xanavi-ai.uz</strong></li>
      </ul>
      <p>
        When you remove our app from your Facebook/Instagram settings, we automatically receive
        a deauthorization callback and delete all data associated with your account within 48 hours.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>8. Children&apos;s Privacy</h2>
      <p>
        Our platform is not intended for use by individuals under the age of 18.
        We do not knowingly collect personal data from children. If we become aware
        that we have collected data from a child, we will delete it promptly.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>9. Cookies</h2>
      <p>
        We use essential cookies for authentication and session management.
        We do not use tracking cookies or third-party advertising cookies.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>10. Changes to This Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. We will notify you of
        significant changes via email or a notice on our platform. Continued use of
        the platform after changes constitutes acceptance of the updated policy.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>11. Contact Us</h2>
      <p>
        If you have questions about this Privacy Policy or our data practices, contact us at:
      </p>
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
