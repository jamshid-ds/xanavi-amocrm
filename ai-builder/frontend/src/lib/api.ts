import { Bot, BotFlow, KnowledgeBase, KnowledgeDocument, Conversation, Message, Agent, AgentTemplate, AgentCreate, AgentUpdate } from './types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

class ApiClient {
  private token: string | null = null;

  setToken(token: string) {
    this.token = token;
    if (typeof window !== 'undefined') {
      localStorage.setItem('token', token);
    }
  }

  getToken(): string | null {
    if (this.token) return this.token;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('token');
    }
    return null;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'An error occurred' }));
      console.error('API Error:', response.status, error);
      throw new Error(error.detail || `HTTP ${response.status}: An error occurred`);
    }

    // Handle empty responses (e.g., DELETE requests)
    const contentLength = response.headers.get('content-length');
    if (response.status === 204 || contentLength === '0' || contentLength === null) {
      const text = await response.text();
      if (!text) {
        return undefined as T;
      }
      try {
        return JSON.parse(text);
      } catch {
        return undefined as T;
      }
    }

    return response.json();
  }

  // Auth
  async login(username: string, password: string): Promise<{ token: string }> {
    const result = await this.request<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    this.setToken(result.token);
    return result;
  }

  // Bots
  async getBots(): Promise<Bot[]> {
    return this.request<Bot[]>('/api/bots');
  }

  async getBot(id: string): Promise<Bot> {
    return this.request<Bot>(`/api/bots/${id}`);
  }

  async createBot(data: Partial<Bot>): Promise<Bot> {
    return this.request<Bot>('/api/bots', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBot(id: string, data: Partial<Bot>): Promise<Bot> {
    return this.request<Bot>(`/api/bots/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteBot(id: string): Promise<void> {
    return this.request<void>(`/api/bots/${id}`, {
      method: 'DELETE',
    });
  }

  async publishBot(id: string): Promise<Bot> {
    return this.request<Bot>(`/api/bots/${id}/publish`, {
      method: 'POST',
    });
  }

  async duplicateBot(id: string): Promise<Bot> {
    return this.request<Bot>(`/api/bots/${id}/duplicate`, {
      method: 'POST',
    });
  }

  async reExtractVariables(botId: string): Promise<{ variables: Record<string, unknown> }> {
    return this.request<{ variables: Record<string, unknown> }>(`/api/bots/${botId}/reextract-variables`, {
      method: 'POST',
    });
  }

  // Flows
  async getFlow(botId: string): Promise<BotFlow> {
    return this.request<BotFlow>(`/api/bots/${botId}/flow`);
  }

  async saveFlow(botId: string, flow: Partial<BotFlow>): Promise<BotFlow> {
    return this.request<BotFlow>(`/api/bots/${botId}/flow`, {
      method: 'PUT',
      body: JSON.stringify(flow),
    });
  }

  async validateFlow(botId: string): Promise<{ valid: boolean; errors: string[] }> {
    return this.request<{ valid: boolean; errors: string[] }>(`/api/bots/${botId}/flow/validate`, {
      method: 'POST',
    });
  }

  // Knowledge Base
  async getKnowledgeBases(): Promise<KnowledgeBase[]> {
    return this.request<KnowledgeBase[]>('/api/knowledge');
  }

  async createKnowledgeBase(data: Partial<KnowledgeBase>): Promise<KnowledgeBase> {
    return this.request<KnowledgeBase>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteKnowledgeBase(id: string): Promise<void> {
    return this.request<void>(`/api/knowledge/${id}`, {
      method: 'DELETE',
    });
  }

  async uploadDocument(kbId: string, file: File): Promise<KnowledgeDocument> {
    const formData = new FormData();
    formData.append('file', file);

    const token = this.getToken();
    const response = await fetch(`${API_BASE}/api/knowledge/${kbId}/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(error.detail);
    }

    return response.json();
  }

  async getDocuments(kbId: string): Promise<KnowledgeDocument[]> {
    return this.request<KnowledgeDocument[]>(`/api/knowledge/${kbId}/documents`);
  }

  async deleteDocument(kbId: string, docId: string): Promise<void> {
    return this.request<void>(`/api/knowledge/${kbId}/documents/${docId}`, {
      method: 'DELETE',
    });
  }

  // Execution
  async testBot(botId: string, message: string): Promise<{
    response: string;
    trace: Array<{ node_id: string; output: string; duration_ms: number }>;
  }> {
    return this.request(`/api/bots/${botId}/test`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  async chatWithBot(botId: string, message: string, conversationId?: string): Promise<{
    response: string;
    conversation_id: string;
  }> {
    return this.request(`/api/bots/${botId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, conversation_id: conversationId }),
    });
  }

  async getConversations(botId: string): Promise<Conversation[]> {
    return this.request<Conversation[]>(`/api/bots/${botId}/conversations`);
  }

  async getMessages(conversationId: string): Promise<Message[]> {
    return this.request<Message[]>(`/api/conversations/${conversationId}/messages`);
  }

  // Instagram Runner
  async getInstagramDevices(): Promise<{
    devices: Array<{ serial: string; status: string; model?: string }>;
    count: number;
  }> {
    return this.request('/api/instagram/devices');
  }

  async startInstagramBot(botId: string, deviceSerial: string): Promise<{
    status: string;
    session_id: string;
    bot_id: string;
    bot_name: string;
    device_serial: string;
  }> {
    return this.request('/api/instagram/start', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId, device_serial: deviceSerial }),
    });
  }

  async stopInstagramBot(): Promise<{ status: string; message: string }> {
    return this.request('/api/instagram/stop', {
      method: 'POST',
    });
  }

  async getInstagramStatus(): Promise<{
    is_running: boolean;
    bot_id?: string;
    bot_name?: string;
    device_serial?: string;
    status: string;
    messages_sent: number;
    started_at?: string;
    last_activity?: string;
    current_cycle: number;
    current_step?: string;
    error?: string;
  }> {
    return this.request('/api/instagram/status');
  }

  async getInstagramSessions(limit: number = 20): Promise<{
    sessions: Array<{
      id: string;
      bot_id: string;
      bot_name: string;
      device_serial: string;
      status: string;
      messages_sent: number;
      cycles_completed: number;
      started_at: string;
      stopped_at?: string;
    }>;
    count: number;
  }> {
    return this.request(`/api/instagram/sessions?limit=${limit}`);
  }

  // Instagram User Tracking & DM Slide
  async trackInstagramUser(botId: string, username: string, data: {
    lastMessageFrom?: 'user' | 'bot';
    conversationId?: string;
  } = {}): Promise<{ status: string; username: string }> {
    return this.request('/api/instagram/users/track', {
      method: 'POST',
      body: JSON.stringify({
        bot_id: botId,
        instagram_username: username,
        last_message_from: data.lastMessageFrom,
        conversation_id: data.conversationId,
      }),
    });
  }

  async getInstagramUsers(botId: string): Promise<{
    users: Array<{
      id: number;
      instagram_username: string;
      conversation_id?: string;
      first_seen_at: string;
      last_message_at?: string;
      last_message_from?: string;
      message_count: number;
      slide_sent_at?: string;
      slide_type?: string;
    }>;
    count: number;
  }> {
    return this.request(`/api/instagram/users?bot_id=${botId}`);
  }

  async checkSlideSent(botId: string, username: string): Promise<{
    sent: boolean;
    sent_at?: string;
    slide_type?: string;
  }> {
    return this.request('/api/instagram/users/check-slide', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId, instagram_username: username }),
    });
  }

  async markSlideSent(botId: string, username: string, slideType: string, slideMessage?: string): Promise<{
    status: string;
    username: string;
    slide_type: string;
    conversation_id?: string;
  }> {
    return this.request('/api/instagram/users/slide-sent', {
      method: 'POST',
      body: JSON.stringify({
        bot_id: botId,
        instagram_username: username,
        slide_type: slideType,
        slide_message: slideMessage,
      }),
    });
  }

  async generateSlideMessage(messages: Array<{ text: string; is_from_me: boolean }>, username: string): Promise<{
    message: string;
    slide_type: 'bought' | 'inquired';
    language?: string;
    customer_name?: string;
    product_name?: string;
  }> {
    return this.request('/api/instagram/slide/generate-message', {
      method: 'POST',
      body: JSON.stringify({ messages, username }),
    });
  }

  async killAdbServer(): Promise<{ status: string; message?: string }> {
    return this.request('/api/instagram/adb/kill-server', {
      method: 'POST',
    });
  }

  // Bot Documents (RAG)
  async getBotDocuments(botId: string): Promise<Array<{
    id: number;
    original_filename: string;
    file_type: string;
    file_size: number;
    processing_status: string;
    processing_error?: string;
    num_chunks?: number;
    num_tokens?: number;
    created_at: string;
  }>> {
    return this.request(`/api/bots/${botId}/documents`);
  }

  async uploadBotDocument(botId: string, file: File): Promise<{
    id: number;
    original_filename: string;
    file_type: string;
    file_size: number;
    processing_status: string;
    message: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);

    const token = this.getToken();
    const response = await fetch(`${API_BASE}/api/bots/${botId}/documents`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(error.detail);
    }

    return response.json();
  }

  async deleteBotDocument(botId: string, docId: number): Promise<void> {
    return this.request<void>(`/api/bots/${botId}/documents/${docId}`, {
      method: 'DELETE',
    });
  }

  async downloadBotDocument(botId: string, docId: number, filename: string): Promise<void> {
    const token = this.getToken();
    const res = await fetch(`${API_BASE}/api/bots/${botId}/documents/${docId}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Telegram API
  async getTelegramConfig(): Promise<{
    is_configured: boolean;
    api_id_set: boolean;
    api_hash_set: boolean;
    source?: 'user' | 'env' | null;
  }> {
    return this.request('/api/telegram/config');
  }

  async saveTelegramConfig(apiId: string, apiHash: string): Promise<{
    success: boolean;
    message: string;
  }> {
    return this.request('/api/telegram/config', {
      method: 'POST',
      body: JSON.stringify({ api_id: apiId, api_hash: apiHash }),
    });
  }

  async getTelegramStatus(): Promise<{
    is_configured: boolean;
    is_authorized: boolean;
    is_running: boolean;
    phone?: string;
    username?: string;
    bot_id?: string;
    bot_name?: string;
    status: string;
    messages_sent: number;
    started_at?: string;
    current_step?: string;
    error?: string;
  }> {
    return this.request('/api/telegram/status');
  }

  async telegramSendCode(phone: string): Promise<{ success: boolean; message: string }> {
    return this.request('/api/telegram/auth/send-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async telegramVerifyCode(phone: string, code: string): Promise<{
    success: boolean;
    needs_2fa?: boolean;
    username?: string;
    phone?: string;
    message?: string;
  }> {
    return this.request('/api/telegram/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
  }

  async telegramVerify2FA(password: string): Promise<{
    success: boolean;
    username?: string;
    phone?: string;
  }> {
    return this.request('/api/telegram/auth/verify-2fa', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  }

  async telegramLogout(): Promise<{ success: boolean }> {
    return this.request('/api/telegram/auth/logout', {
      method: 'POST',
    });
  }

  async telegramStart(botId: string): Promise<{
    success: boolean;
    bot_id: string;
    bot_name: string;
    message: string;
  }> {
    return this.request('/api/telegram/start', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId }),
    });
  }

  async telegramStop(): Promise<{ success: boolean; message: string }> {
    return this.request('/api/telegram/stop', {
      method: 'POST',
    });
  }

  async getTelegramLogs(): Promise<{ logs: string[] }> {
    return this.request('/api/telegram/logs');
  }

  async clearTelegramLogs(): Promise<{ success: boolean }> {
    return this.request('/api/telegram/logs/clear', {
      method: 'POST',
    });
  }

  // Instagram API (server-side, no device needed)
  async instagramAPITestLogin(username: string, password: string, proxy?: string): Promise<{
    success: boolean;
    username?: string;
    full_name?: string;
    error?: string;
    requires_2fa?: boolean;
  }> {
    return this.request('/api/instagram-api/test-login', {
      method: 'POST',
      body: JSON.stringify({ username, password, proxy: proxy || undefined }),
    });
  }

  async instagramAPIVerify2FA(username: string, password: string, verificationCode: string, proxy?: string): Promise<{
    success: boolean;
    username?: string;
    full_name?: string;
    error?: string;
  }> {
    return this.request('/api/instagram-api/verify-2fa', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        verification_code: verificationCode,
        proxy: proxy || undefined
      }),
    });
  }

  async instagramAPILoginSession(sessionId: string, proxy?: string): Promise<{
    success: boolean;
    username?: string;
    full_name?: string;
    error?: string;
  }> {
    return this.request('/api/instagram-api/login-session', {
      method: 'POST',
      body: JSON.stringify({
        session_id: sessionId,
        proxy: proxy || undefined
      }),
    });
  }

  async instagramAPIStart(botId: string, username: string, password: string, proxy?: string): Promise<{
    status: string;
    bot_id: string;
    bot_name: string;
    message: string;
  }> {
    return this.request('/api/instagram-api/start', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId, username, password, proxy: proxy || undefined }),
    });
  }

  async instagramAPIStop(): Promise<{
    status: string;
    message: string;
  }> {
    return this.request('/api/instagram-api/stop', {
      method: 'POST',
    });
  }

  async instagramAPIStatus(): Promise<{
    is_running: boolean;
    bot_id?: string;
    status: string;
    messages_sent: number;
    current_cycle: number;
    current_step?: string;
    error?: string;
    started_at?: string;
  }> {
    return this.request('/api/instagram-api/status');
  }
  // Instagram Graph API (Official Meta API - webhook-based)
  async instagramGraphConfigure(config: {
    page_id: string;
    page_access_token: string;
    instagram_account_id: string;
    app_secret: string;
    verify_token: string;
  }): Promise<{ status: string; message: string }> {
    return this.request('/api/instagram-graph/configure', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  }

  async instagramGraphGetConfig(): Promise<{
    is_configured: boolean;
    config: {
      page_id: string;
      instagram_account_id: string;
      access_token_preview: string;
      verify_token: string;
    } | null;
  }> {
    return this.request('/api/instagram-graph/config');
  }

  async instagramGraphStart(botId: string): Promise<{ status: string; message: string }> {
    return this.request('/api/instagram-graph/start', {
      method: 'POST',
      body: JSON.stringify({ bot_id: botId }),
    });
  }

  async instagramGraphStop(): Promise<{ status: string }> {
    return this.request('/api/instagram-graph/stop', {
      method: 'POST',
    });
  }

  async instagramGraphStatus(): Promise<{
    is_configured: boolean;
    is_active: boolean;
    bot_id: string | null;
    messages_received: number;
    messages_sent: number;
    started_at: string | null;
    error: string | null;
  }> {
    return this.request('/api/instagram-graph/status');
  }

  async instagramGraphTestConfig(): Promise<{
    status: string;
    message: string;
    conversations_found: number;
  }> {
    return this.request('/api/instagram-graph/test-config', {
      method: 'POST',
    });
  }

  // Agents (Multi-agent system)
  async getAgents(): Promise<Agent[]> {
    return this.request<Agent[]>('/api/agents');
  }

  async getAgent(id: string): Promise<Agent> {
    return this.request<Agent>(`/api/agents/${id}`);
  }

  async createAgent(data: AgentCreate): Promise<Agent> {
    return this.request<Agent>('/api/agents', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAgent(id: string, data: AgentUpdate): Promise<Agent> {
    return this.request<Agent>(`/api/agents/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAgent(id: string): Promise<void> {
    return this.request<void>(`/api/agents/${id}`, {
      method: 'DELETE',
    });
  }

  async duplicateAgent(id: string): Promise<Agent> {
    return this.request<Agent>(`/api/agents/${id}/duplicate`, {
      method: 'POST',
    });
  }

  async getAgentTemplates(): Promise<AgentTemplate[]> {
    return this.request<AgentTemplate[]>('/api/agents/templates');
  }

  async createAgentFromTemplate(templateId: string): Promise<Agent> {
    return this.request<Agent>('/api/agents/from-template', {
      method: 'POST',
      body: JSON.stringify({ template_id: templateId }),
    });
  }

  async createCustomAgent(): Promise<Agent> {
    return this.request<Agent>('/api/agents/custom', {
      method: 'POST',
    });
  }

  // User Documents (for RAG)
  async getUserDocuments(): Promise<Array<{
    id: number;
    filename: string;
    original_filename: string;
    display_name: string | null;
    file_type: string;
    file_size: number;
    upload_date: string;
    processing_status: string;
    processing_error: string | null;
    num_chunks: number;
    num_tokens: number | null;
  }>> {
    return this.request('/api/documents');
  }

  async uploadUserDocument(file: File, displayName?: string): Promise<{
    id: number;
    filename: string;
    original_filename: string;
    display_name: string | null;
  }> {
    const token = this.getToken();
    const formData = new FormData();
    formData.append('file', file);
    if (displayName) {
      formData.append('display_name', displayName);
    }
    const response = await fetch(`${API_BASE}/api/documents`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
      body: formData,
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(error.detail || 'Upload failed');
    }
    return response.json();
  }

  async updateDocumentDisplayName(docId: number, displayName: string): Promise<void> {
    return this.request(`/api/documents/${docId}/display-name`, {
      method: 'PUT',
      body: JSON.stringify({ display_name: displayName }),
    });
  }

  async deleteUserDocument(docId: number): Promise<void> {
    return this.request(`/api/documents/${docId}`, {
      method: 'DELETE',
    });
  }

  async downloadUserDocument(docId: number, filename: string, versionId?: number): Promise<void> {
    const token = this.getToken();
    const url = versionId
      ? `${API_BASE}/api/documents/${docId}/download?version_id=${versionId}`
      : `${API_BASE}/api/documents/${docId}/download`;
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });

    if (!response.ok) throw new Error('Download failed');

    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(blobUrl);
    document.body.removeChild(a);
  }

  // Document Versions
  async getDocumentVersions(docId: number): Promise<{
    document_id: number;
    active_version_id: number | null;
    versions: Array<{
      id: number;
      version_number: number;
      original_filename: string;
      file_type: string;
      file_size: number;
      processing_status: string;
      processing_error?: string | null;
      num_chunks: number;
      num_tokens?: number | null;
      keywords?: string | null;
      created_at: string;
      is_active: boolean;
    }>;
  }> {
    return this.request(`/api/documents/${docId}/versions`);
  }

  async uploadDocumentVersion(docId: number, file: File, makeActive: boolean = true): Promise<{
    document_id: number;
    version_id: number;
    version_number: number;
    original_filename: string;
    file_type: string;
    file_size: number;
    processing_status: string;
    is_active: boolean;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('make_active', makeActive.toString());

    const token = this.getToken();
    const response = await fetch(`${API_BASE}/api/documents/${docId}/versions`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.detail || 'Upload failed');
    }

    return response.json();
  }

  async setActiveVersion(docId: number, versionId: number): Promise<{
    document_id: number;
    active_version_id: number;
    message: string;
  }> {
    return this.request(`/api/documents/${docId}/active`, {
      method: 'PUT',
      body: JSON.stringify({ version_id: versionId }),
    });
  }

  async deleteDocumentVersion(docId: number, versionId: number): Promise<void> {
    return this.request(`/api/documents/${docId}/versions/${versionId}`, {
      method: 'DELETE',
    });
  }

  // Agent-Document links
  async getAgentDocuments(agentId: string): Promise<Array<{
    id: number;
    agent_id: string;
    document_id: number;
    filename: string;
    original_filename: string;
    display_name: string | null;
    file_type: string;
    processing_status: string;
    created_at: string;
  }>> {
    return this.request(`/api/agents/${agentId}/documents`);
  }

  async linkDocumentsToAgent(agentId: string, documentIds: number[]): Promise<void> {
    return this.request(`/api/agents/${agentId}/documents`, {
      method: 'POST',
      body: JSON.stringify({ document_ids: documentIds }),
    });
  }

  async updateAgentDocuments(agentId: string, documentIds: number[]): Promise<void> {
    return this.request(`/api/agents/${agentId}/documents`, {
      method: 'PUT',
      body: JSON.stringify({ document_ids: documentIds }),
    });
  }

  async unlinkDocumentFromAgent(agentId: string, documentId: number): Promise<void> {
    return this.request(`/api/agents/${agentId}/documents/${documentId}`, {
      method: 'DELETE',
    });
  }
}

export const api = new ApiClient();
export default api;
