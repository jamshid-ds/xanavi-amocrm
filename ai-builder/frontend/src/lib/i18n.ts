// Internationalization (i18n) system

export type Language = 'uz' | 'en' | 'ru';

export const translations = {
  uz: {
    // Header
    appName: 'AI Bot Builder',
    appSubtitle: 'Xanavi Platform',
    logout: 'Chiqish',

    // Main page
    myBots: 'Botlarim',
    myBotsDesc: 'AI botlaringizni yarating va boshqaring',
    searchBots: 'Botlarni qidirish...',
    newBot: 'Yangi Bot',
    createFirstBot: 'Birinchi botingizni yarating',
    createFirstBotDesc: 'AI botlar yaratish uchun "Yangi Bot" tugmasini bosing',

    // Bot card
    draft: 'Qoralama',
    published: 'Nashr qilingan',
    archived: 'Arxivlangan',
    version: 'Versiya',
    edit: 'Tahrirlash',
    duplicate: 'Nusxalash',
    delete: 'O\'chirish',
    publish: 'Nashr qilish',

    // Create bot modal
    createBot: 'Bot yaratish',
    botName: 'Bot nomi',
    botNamePlaceholder: 'Masalan: Savdo yordamchisi',
    botDescription: 'Tavsif (ixtiyoriy)',
    botDescriptionPlaceholder: 'Bot haqida qisqacha...',
    cancel: 'Bekor qilish',
    create: 'Yaratish',

    // Flow editor
    backToBots: 'Botlarga qaytish',
    save: 'Saqlash',
    saving: 'Saqlanmoqda...',
    saved: 'Saqlandi',
    test: 'Test',
    nodeLibrary: 'Nodelar kutubxonasi',

    // Node categories
    categoryAI: 'AI',
    categoryFlow: 'Oqim',
    categoryData: 'Ma\'lumot',
    categoryInteraction: 'Interaksiya',

    // Node types
    nodeStart: 'Boshlash',
    nodeStartDesc: 'Oqim boshlanishi',
    nodeLLM: 'LLM Generation',
    nodeLLMDesc: 'AI matn generatsiyasi',
    nodeRouter: 'Semantic Router',
    nodeRouterDesc: 'Intent klassifikatsiya',
    nodeKnowledge: 'Bilimlar bazasi',
    nodeKnowledgeDesc: 'RAG kontekst olish',
    nodeAPI: 'API Action',
    nodeAPIDesc: 'Tashqi API chaqiruv',
    nodeUserInput: 'Foydalanuvchi kirishi',
    nodeUserInputDesc: 'Ma\'lumot yig\'ish',
    nodeLogic: 'Mantiq / Shart',
    nodeLogicDesc: 'IF/ELSE tarmoqlanish',
    nodeExtractor: 'Structured Extractor',
    nodeExtractorDesc: 'Matndan JSON ajratish',
    nodeHuman: 'Inson yordami',
    nodeHumanDesc: 'Operatorga o\'tkazish',
    nodeResponse: 'Javob',
    nodeResponseDesc: 'Foydalanuvchiga xabar',

    // Node config
    nodeConfig: 'Node sozlamalari',
    nodeName: 'Nomi',
    deleteNode: 'Nodeni o\'chirish',
    deleteNodeConfirm: 'Bu nodeni o\'chirmoqchimisiz?',

    // LLM config
    provider: 'Provider',
    model: 'Model',
    temperature: 'Temperatura',
    temperatureHint: 'Yuqori = kreativ, past = aniq',
    maxTokens: 'Maksimal tokenlar',
    systemPrompt: 'System Prompt',
    systemPromptHint: 'AI ga berilgan ko\'rsatmalar',
    outputVariable: 'Chiqish o\'zgaruvchisi',
    outputVariableHint: 'Natija saqlanadigan o\'zgaruvchi',
    enableTools: 'Tools (Function Calling)',
    enableToolsHint: 'AI real ma\'lumot olish uchun',

    // Tools
    toolStats: 'Statistika',
    toolStatsDesc: 'Umumiy statistika olish',
    toolOperators: 'Operatorlar',
    toolOperatorsDesc: 'Operatorlar reytingi',
    toolQuality: 'Sifat',
    toolQualityDesc: 'Sifat baholash',
    toolObjections: 'E\'tirozlar',
    toolObjectionsDesc: 'E\'tirozlar statistikasi',
    toolSearch: 'Qidiruv',
    toolSearchDesc: 'Ma\'lumotlarni qidirish',

    // Router config
    routes: 'Yo\'nalishlar',
    routeName: 'Yo\'nalish nomi',
    routeDescription: 'Klassifikatsiya uchun tavsif',
    addRoute: 'Yo\'nalish qo\'shish',
    fallback: 'Fallback',

    // Logic config
    logic: 'Mantiq',
    logicAnd: 'VA (hammasi mos kelishi kerak)',
    logicOr: 'YOKI (bittasi mos kelsa bas)',
    conditions: 'Shartlar',
    variable: 'O\'zgaruvchi',
    operator: 'Operator',
    value: 'Qiymat',
    addCondition: 'Shart qo\'shish',
    opEquals: 'Teng',
    opNotEquals: 'Teng emas',
    opContains: 'O\'z ichiga oladi',
    opGreater: 'Katta',
    opLess: 'Kichik',
    opRegex: 'Regex',

    // Input config
    inputType: 'Kiritish turi',
    inputTypeText: 'Matn',
    inputTypeNumber: 'Raqam',
    inputTypeEmail: 'Email',
    inputTypePhone: 'Telefon',
    inputTypeSelect: 'Tanlash',
    prompt: 'Savol',
    promptHint: 'Foydalanuvchiga ko\'rsatiladigan savol',
    saveToVariable: 'O\'zgaruvchiga saqlash',
    timeout: 'Kutish vaqti (soniya)',

    // Response config
    message: 'Xabar',
    messageHint: '{{o\'zgaruvchi}} ishlatish mumkin',
    markdown: 'Markdown',
    markdownHint: 'Formatlangan matn',

    // Human config
    reason: 'Sabab',
    reasonHint: 'Nima uchun inson yordami kerak',
    systemMessage: 'Tizim xabari',
    systemMessageHint: 'Foydalanuvchiga ko\'rsatiladigan xabar',
    notifyAdmin: 'Adminni xabardor qilish',
    notifyAdminHint: 'Yangi so\'rov haqida bildirishnoma',

    // API config
    method: 'Metod',
    url: 'URL',
    urlHint: 'API endpoint manzili',
    body: 'Body (JSON)',
    bodyHint: '{{o\'zgaruvchi}} ishlatish mumkin',

    // Knowledge config
    knowledgeBase: 'Bilimlar bazasi',
    selectKB: 'Bazani tanlang...',
    topK: 'Top K',
    topKHint: 'Qancha hujjat qaytarilsin',
    threshold: 'Chegara',
    thresholdHint: 'Minimal o\'xshashlik darajasi',

    // Extractor config
    inputVariable: 'Kirish o\'zgaruvchisi',
    schema: 'Schema (JSON)',
    schemaHint: 'Chiqarish uchun maydonlar strukturasi',

    // Start config
    trigger: 'Trigger turi',
    triggerMessage: 'Xabar kelganda',
    triggerWebhook: 'Webhook',
    triggerScheduled: 'Rejali',

    // Test panel
    testBot: 'Botni test qilish',
    typeMessage: 'Xabar yozing...',
    send: 'Yuborish',

    // Errors
    errorLoadingBots: 'Botlarni yuklashda xatolik',
    errorCreatingBot: 'Bot yaratishda xatolik',
    errorSavingFlow: 'Flowni saqlashda xatolik',
    errorUnknown: 'Noma\'lum xatolik',

    // Login
    login: 'Login',
    username: 'Foydalanuvchi nomi',
    password: 'Parol',
    loginButton: 'Kirish',
    loginError: 'Login yoki parol xato',
    loginSubtitle: 'Xanavi Platformaga kirish',
    copyright: 'Xanavi AI Platform © 2024',

    // Node display texts
    triggerLabel: 'Trigger',
    onMessage: 'Xabar kelganda',
    noMessageConfigured: 'Xabar sozlanmagan',
    enterPrompt: 'Savol kiriting...',
    saveTo: 'Saqlash',
    type: 'Turi',
    nodeTrue: 'TRUE',
    nodeFalse: 'FALSE',
    testError: 'Xatolik: Javob olishda muammo yuz berdi',
    input: 'Kirish',
    noSchemaDefined: 'Schema aniqlanmagan',
    more: 'yana',
    userRequestedAssistance: 'Foydalanuvchi yordam so\'radi',

    // Editor page
    back: 'Orqaga',
    active: 'Faol',
    unsaved: 'Saqlanmagan',
    loading: 'Yuklanmoqda...',
    publishConfirm: 'Bu botni nashr qilmoqchimisiz?',
    testChat: 'Test Chat',
    testBotDesc: 'Botni sinab ko\'ring',
    sendMessage: 'Xabar yuboring',
    toTestBot: 'Botingizni sinab ko\'rish uchun',
    typing: 'Yozmoqda...',
    clear: 'Tozalash',
    close: 'Yopish',
    you: 'Siz',
    assistant: 'Yordamchi',

    // Node library
    nodes: 'Nodlar',
    dragAndDrop: 'Sudrab tashlang',
    searchNodes: 'Nodlarni qidirish...',
    nothingFound: 'Hech narsa topilmadi',
    dragToCanvas: 'Nodlarni canvasga sudrab tashlang',
    dropNodesHint: 'Nodlarni chap paneldan sudrab tashlang',
    orConnectNodes: 'yoki mavjud nodlarni bog\'lang',

    // Node config
    name: 'Nomi',
    remove: 'O\'chirish',

    // Instagram Runner
    runOnInstagram: 'Instagramda ishga tushirish',
    instagramRunner: 'Instagram Runner',
    instagramRunnerWebAdb: 'Instagram Runner (WebADB)',
    selectDevice: 'Qurilmani tanlang',
    noDevicesFound: 'Qurilma topilmadi',
    connectDevice: 'ADB orqali qurilmani ulang',
    refreshDevices: 'Yangilash',
    startBot: 'Boshlash',
    stopBot: 'To\'xtatish',
    botRunning: 'Bot ishlayapti',
    botPaused: 'Bot kutmoqda (15 daqiqa)',
    botStopped: 'Bot to\'xtagan',
    botWaiting: 'Kutmoqda',
    botError: 'Xatolik',
    botConnected: 'Ulangan',
    botDisconnected: 'Ulanmagan',
    messagesSent: 'Yuborilgan xabarlar',
    messagesSentShort: 'Yuborildi',
    currentCycle: 'Joriy tsikl',
    cycleShort: 'Sikl',
    startedAt: 'Boshlangan vaqt',
    lastActivity: 'Oxirgi faollik',
    runningOn: 'Qurilma',
    stopConfirm: 'Botni to\'xtatmoqchimisiz?',
    alreadyRunning: 'Bot allaqachon ishlayapti',
    deviceNotConnected: 'Qurilma ulanmagan',
    phoneNotConnected: 'Telefon ulanmagan',
    connectPhoneDesc: 'Android telefonni USB orqali kompyuterga ulang va quyidagi tugmani bosing',
    connectToPhone: 'Telefonga ulanish',
    usbDebuggingNote: '* USB Debugging yoqilgan bo\'lishi kerak',
    disconnect: 'Uzish',
    webUsbNotSupported: 'WebUSB qo\'llab-quvvatlanmaydi',
    webUsbNotSupportedDesc: 'Bu funksiya faqat Chrome yoki Edge browserlarida ishlaydi. Iltimos, Chrome browser ishlatib ko\'ring.',
    logs: 'Loglar',
    logsPlaceholder: 'Loglar bu yerda ko\'rinadi...',

    // Common
    changeLanguage: 'Tilni o\'zgartirish',

    // Bot Settings
    settings: 'Sozlamalar',
    botSettings: 'Bot sozlamalari',
    instagramBotSettings: 'Instagram bot sozlamalari',

    // Documents (RAG)
    documents: 'Hujjatlar',
    documentsDesc: 'RAG uchun bilimlar bazasi',
    uploadDocument: 'Hujjat yuklash',
    noDocuments: 'Hujjatlar yo\'q',
    noDocumentsDesc: 'PDF, DOCX yoki TXT fayllarni yuklang',
    dragDropFiles: 'Fayllarni bu yerga tashlang',
    orClickToUpload: 'yoki yuklash uchun bosing',
    supportedFormats: 'PDF, DOCX, TXT (max 25MB)',
    processing: 'Qayta ishlanmoqda...',
    processingDoc: 'Hujjat qayta ishlanmoqda',
    completed: 'Tayyor',
    failed: 'Xatolik',
    chunks: 'chunk',
    tokens: 'token',
    deleteDocConfirm: 'Bu hujjatni o\'chirmoqchimisiz?',
    uploadSuccess: 'Hujjat yuklandi',
    uploadError: 'Yuklashda xatolik',
    responseOrder: 'Javob tartibi',
    priorityMode: 'Priority Mode',
    priorityModeDesc: 'Javob bergan user qaytib yozsa — darhol javob beradi, keyin qolganlarni davom ettiradi',
    sequentialMode: 'Sequential Mode',
    sequentialModeDesc: 'Barcha unread xabarlarga ketma-ket javob beradi, yangi kelganlarni oxirida ko\'radi',
    recommended: 'Tavsiya',
    humanLikeTyping: 'Human-like Typing',
    humanLikeTypingDesc: 'Tabiiy yozish simulyatsiyasi',
    typingDurationNote: 'Xabar uzunligiga qarab 2-15 sekund "typing..." ko\'rsatadi',
    settingsSaveNote: 'Sozlamalar flow bilan birga saqlanadi va bot ishga tushganda avtomatik yuklanadi',
  },

  en: {
    // Header
    appName: 'AI Bot Builder',
    appSubtitle: 'Xanavi Platform',
    logout: 'Logout',

    // Main page
    myBots: 'My Bots',
    myBotsDesc: 'Create and manage your AI bots',
    searchBots: 'Search bots...',
    newBot: 'New Bot',
    createFirstBot: 'Create your first bot',
    createFirstBotDesc: 'Click "New Bot" button to create AI bots',

    // Bot card
    draft: 'Draft',
    published: 'Published',
    archived: 'Archived',
    version: 'Version',
    edit: 'Edit',
    duplicate: 'Duplicate',
    delete: 'Delete',
    publish: 'Publish',

    // Create bot modal
    createBot: 'Create Bot',
    botName: 'Bot name',
    botNamePlaceholder: 'E.g.: Sales assistant',
    botDescription: 'Description (optional)',
    botDescriptionPlaceholder: 'Brief about the bot...',
    cancel: 'Cancel',
    create: 'Create',

    // Flow editor
    backToBots: 'Back to Bots',
    save: 'Save',
    saving: 'Saving...',
    saved: 'Saved',
    test: 'Test',
    nodeLibrary: 'Node Library',

    // Node categories
    categoryAI: 'AI',
    categoryFlow: 'Flow',
    categoryData: 'Data',
    categoryInteraction: 'Interaction',

    // Node types
    nodeStart: 'Start',
    nodeStartDesc: 'Flow entry point',
    nodeLLM: 'LLM Generation',
    nodeLLMDesc: 'AI text generation',
    nodeRouter: 'Semantic Router',
    nodeRouterDesc: 'Intent classification',
    nodeKnowledge: 'Knowledge Base',
    nodeKnowledgeDesc: 'RAG context retrieval',
    nodeAPI: 'API Action',
    nodeAPIDesc: 'External API call',
    nodeUserInput: 'User Input',
    nodeUserInputDesc: 'Collect user data',
    nodeLogic: 'Logic / Condition',
    nodeLogicDesc: 'IF/ELSE branching',
    nodeExtractor: 'Structured Extractor',
    nodeExtractorDesc: 'Extract JSON from text',
    nodeHuman: 'Human Takeover',
    nodeHumanDesc: 'Escalate to agent',
    nodeResponse: 'Response',
    nodeResponseDesc: 'Send message to user',

    // Node config
    nodeConfig: 'Node Settings',
    nodeName: 'Name',
    deleteNode: 'Delete Node',
    deleteNodeConfirm: 'Are you sure you want to delete this node?',

    // LLM config
    provider: 'Provider',
    model: 'Model',
    temperature: 'Temperature',
    temperatureHint: 'Higher = creative, lower = precise',
    maxTokens: 'Max Tokens',
    systemPrompt: 'System Prompt',
    systemPromptHint: 'Instructions for the AI',
    outputVariable: 'Output Variable',
    outputVariableHint: 'Variable to store the result',
    enableTools: 'Tools (Function Calling)',
    enableToolsHint: 'Enable AI to fetch real data',

    // Tools
    toolStats: 'Statistics',
    toolStatsDesc: 'Get general statistics',
    toolOperators: 'Operators',
    toolOperatorsDesc: 'Operator rankings',
    toolQuality: 'Quality',
    toolQualityDesc: 'Quality assessment',
    toolObjections: 'Objections',
    toolObjectionsDesc: 'Objection statistics',
    toolSearch: 'Search',
    toolSearchDesc: 'Search data',

    // Router config
    routes: 'Routes',
    routeName: 'Route name',
    routeDescription: 'Description for classification',
    addRoute: 'Add Route',
    fallback: 'Fallback',

    // Logic config
    logic: 'Logic',
    logicAnd: 'AND (all must match)',
    logicOr: 'OR (any match is enough)',
    conditions: 'Conditions',
    variable: 'Variable',
    operator: 'Operator',
    value: 'Value',
    addCondition: 'Add Condition',
    opEquals: 'Equals',
    opNotEquals: 'Not equals',
    opContains: 'Contains',
    opGreater: 'Greater than',
    opLess: 'Less than',
    opRegex: 'Regex',

    // Input config
    inputType: 'Input Type',
    inputTypeText: 'Text',
    inputTypeNumber: 'Number',
    inputTypeEmail: 'Email',
    inputTypePhone: 'Phone',
    inputTypeSelect: 'Select',
    prompt: 'Prompt',
    promptHint: 'Question shown to user',
    saveToVariable: 'Save to Variable',
    timeout: 'Timeout (seconds)',

    // Response config
    message: 'Message',
    messageHint: 'Use {{variable}} for dynamic content',
    markdown: 'Markdown',
    markdownHint: 'Formatted text',

    // Human config
    reason: 'Reason',
    reasonHint: 'Why human help is needed',
    systemMessage: 'System Message',
    systemMessageHint: 'Message shown to user',
    notifyAdmin: 'Notify Admin',
    notifyAdminHint: 'Send notification about new request',

    // API config
    method: 'Method',
    url: 'URL',
    urlHint: 'API endpoint address',
    body: 'Body (JSON)',
    bodyHint: 'Use {{variable}} for dynamic content',

    // Knowledge config
    knowledgeBase: 'Knowledge Base',
    selectKB: 'Select a base...',
    topK: 'Top K',
    topKHint: 'Number of documents to retrieve',
    threshold: 'Threshold',
    thresholdHint: 'Minimum similarity score',

    // Extractor config
    inputVariable: 'Input Variable',
    schema: 'Schema (JSON)',
    schemaHint: 'Structure of fields to extract',

    // Start config
    trigger: 'Trigger Type',
    triggerMessage: 'On message',
    triggerWebhook: 'Webhook',
    triggerScheduled: 'Scheduled',

    // Test panel
    testBot: 'Test Bot',
    typeMessage: 'Type a message...',
    send: 'Send',

    // Errors
    errorLoadingBots: 'Error loading bots',
    errorCreatingBot: 'Error creating bot',
    errorSavingFlow: 'Error saving flow',
    errorUnknown: 'Unknown error',

    // Login
    login: 'Login',
    username: 'Username',
    password: 'Password',
    loginButton: 'Login',
    loginError: 'Invalid username or password',
    loginSubtitle: 'Sign in to Xanavi Platform',
    copyright: 'Xanavi AI Platform © 2024',

    // Node display texts
    triggerLabel: 'Trigger',
    onMessage: 'On Message',
    noMessageConfigured: 'No message configured',
    enterPrompt: 'Enter prompt...',
    saveTo: 'Save to',
    type: 'Type',
    nodeTrue: 'TRUE',
    nodeFalse: 'FALSE',
    testError: 'Error: Failed to get response',
    input: 'Input',
    noSchemaDefined: 'No schema defined',
    more: 'more',
    userRequestedAssistance: 'User requested assistance',

    // Editor page
    back: 'Back',
    active: 'Active',
    unsaved: 'Unsaved',
    loading: 'Loading...',
    publishConfirm: 'Do you want to publish this bot?',
    testChat: 'Test Chat',
    testBotDesc: 'Test your bot',
    sendMessage: 'Send a message',
    toTestBot: 'to test your bot',
    typing: 'Typing...',
    clear: 'Clear',
    close: 'Close',
    you: 'You',
    assistant: 'Assistant',

    // Node library
    nodes: 'Nodes',
    dragAndDrop: 'Drag and drop',
    searchNodes: 'Search nodes...',
    nothingFound: 'Nothing found',
    dragToCanvas: 'Drag nodes to canvas',
    dropNodesHint: 'Drag nodes from left panel',
    orConnectNodes: 'or connect existing nodes',

    // Node config
    name: 'Name',
    remove: 'Remove',

    // Instagram Runner
    runOnInstagram: 'Run on Instagram',
    instagramRunner: 'Instagram Runner',
    instagramRunnerWebAdb: 'Instagram Runner (WebADB)',
    selectDevice: 'Select device',
    noDevicesFound: 'No devices found',
    connectDevice: 'Connect device via ADB',
    refreshDevices: 'Refresh',
    startBot: 'Start',
    stopBot: 'Stop',
    botRunning: 'Bot is running',
    botPaused: 'Bot is paused (15 min)',
    botStopped: 'Bot stopped',
    botWaiting: 'Waiting',
    botError: 'Error',
    botConnected: 'Connected',
    botDisconnected: 'Disconnected',
    messagesSent: 'Messages sent',
    messagesSentShort: 'Sent',
    currentCycle: 'Current cycle',
    cycleShort: 'Cycle',
    startedAt: 'Started at',
    lastActivity: 'Last activity',
    runningOn: 'Device',
    stopConfirm: 'Do you want to stop the bot?',
    alreadyRunning: 'Bot is already running',
    deviceNotConnected: 'Device not connected',
    phoneNotConnected: 'Phone not connected',
    connectPhoneDesc: 'Connect your Android phone via USB and click the button below',
    connectToPhone: 'Connect to phone',
    usbDebuggingNote: '* USB Debugging must be enabled',
    disconnect: 'Disconnect',
    webUsbNotSupported: 'WebUSB not supported',
    webUsbNotSupportedDesc: 'This feature only works in Chrome or Edge browsers. Please try using Chrome.',
    logs: 'Logs',
    logsPlaceholder: 'Logs will appear here...',

    // Common
    changeLanguage: 'Change Language',

    // Bot Settings
    settings: 'Settings',
    botSettings: 'Bot Settings',
    instagramBotSettings: 'Instagram bot settings',

    // Documents (RAG)
    documents: 'Documents',
    documentsDesc: 'Knowledge base for RAG',
    uploadDocument: 'Upload Document',
    noDocuments: 'No documents',
    noDocumentsDesc: 'Upload PDF, DOCX or TXT files',
    dragDropFiles: 'Drop files here',
    orClickToUpload: 'or click to upload',
    supportedFormats: 'PDF, DOCX, TXT (max 25MB)',
    processing: 'Processing...',
    processingDoc: 'Document is being processed',
    completed: 'Completed',
    failed: 'Failed',
    chunks: 'chunks',
    tokens: 'tokens',
    deleteDocConfirm: 'Are you sure you want to delete this document?',
    uploadSuccess: 'Document uploaded',
    uploadError: 'Upload failed',

    responseOrder: 'Response Order',
    priorityMode: 'Priority Mode',
    priorityModeDesc: 'If a responded user writes back — responds immediately, then continues with others',
    sequentialMode: 'Sequential Mode',
    sequentialModeDesc: 'Responds to all unread messages in order, handles new ones at the end',
    recommended: 'Recommended',
    humanLikeTyping: 'Human-like Typing',
    humanLikeTypingDesc: 'Natural typing simulation',
    typingDurationNote: 'Shows "typing..." for 2-15 seconds based on message length',
    settingsSaveNote: 'Settings are saved with the flow and loaded automatically when the bot starts',
  },

  ru: {
    // Header
    appName: 'AI Bot Builder',
    appSubtitle: 'Xanavi Platform',
    logout: 'Выход',

    // Main page
    myBots: 'Мои боты',
    myBotsDesc: 'Создавайте и управляйте своими AI ботами',
    searchBots: 'Поиск ботов...',
    newBot: 'Новый бот',
    createFirstBot: 'Создайте своего первого бота',
    createFirstBotDesc: 'Нажмите "Новый бот" для создания AI ботов',

    // Bot card
    draft: 'Черновик',
    published: 'Опубликован',
    archived: 'Архивирован',
    version: 'Версия',
    edit: 'Редактировать',
    duplicate: 'Дублировать',
    delete: 'Удалить',
    publish: 'Опубликовать',

    // Create bot modal
    createBot: 'Создать бота',
    botName: 'Название бота',
    botNamePlaceholder: 'Например: Помощник продаж',
    botDescription: 'Описание (необязательно)',
    botDescriptionPlaceholder: 'Кратко о боте...',
    cancel: 'Отмена',
    create: 'Создать',

    // Flow editor
    backToBots: 'К ботам',
    save: 'Сохранить',
    saving: 'Сохранение...',
    saved: 'Сохранено',
    test: 'Тест',
    nodeLibrary: 'Библиотека нодов',

    // Node categories
    categoryAI: 'AI',
    categoryFlow: 'Поток',
    categoryData: 'Данные',
    categoryInteraction: 'Взаимодействие',

    // Node types
    nodeStart: 'Старт',
    nodeStartDesc: 'Точка входа потока',
    nodeLLM: 'LLM Generation',
    nodeLLMDesc: 'AI генерация текста',
    nodeRouter: 'Semantic Router',
    nodeRouterDesc: 'Классификация интентов',
    nodeKnowledge: 'База знаний',
    nodeKnowledgeDesc: 'RAG получение контекста',
    nodeAPI: 'API Action',
    nodeAPIDesc: 'Внешний API вызов',
    nodeUserInput: 'Ввод пользователя',
    nodeUserInputDesc: 'Сбор данных',
    nodeLogic: 'Логика / Условие',
    nodeLogicDesc: 'IF/ELSE ветвление',
    nodeExtractor: 'Structured Extractor',
    nodeExtractorDesc: 'Извлечение JSON из текста',
    nodeHuman: 'Передача человеку',
    nodeHumanDesc: 'Эскалация оператору',
    nodeResponse: 'Ответ',
    nodeResponseDesc: 'Сообщение пользователю',

    // Node config
    nodeConfig: 'Настройки нода',
    nodeName: 'Название',
    deleteNode: 'Удалить нод',
    deleteNodeConfirm: 'Вы уверены, что хотите удалить этот нод?',

    // LLM config
    provider: 'Провайдер',
    model: 'Модель',
    temperature: 'Температура',
    temperatureHint: 'Выше = креативнее, ниже = точнее',
    maxTokens: 'Макс. токенов',
    systemPrompt: 'System Prompt',
    systemPromptHint: 'Инструкции для AI',
    outputVariable: 'Выходная переменная',
    outputVariableHint: 'Переменная для сохранения результата',
    enableTools: 'Tools (Function Calling)',
    enableToolsHint: 'AI может получать реальные данные',

    // Tools
    toolStats: 'Статистика',
    toolStatsDesc: 'Получить общую статистику',
    toolOperators: 'Операторы',
    toolOperatorsDesc: 'Рейтинг операторов',
    toolQuality: 'Качество',
    toolQualityDesc: 'Оценка качества',
    toolObjections: 'Возражения',
    toolObjectionsDesc: 'Статистика возражений',
    toolSearch: 'Поиск',
    toolSearchDesc: 'Поиск данных',

    // Router config
    routes: 'Маршруты',
    routeName: 'Название маршрута',
    routeDescription: 'Описание для классификации',
    addRoute: 'Добавить маршрут',
    fallback: 'Fallback',

    // Logic config
    logic: 'Логика',
    logicAnd: 'И (все должны совпасть)',
    logicOr: 'ИЛИ (достаточно одного)',
    conditions: 'Условия',
    variable: 'Переменная',
    operator: 'Оператор',
    value: 'Значение',
    addCondition: 'Добавить условие',
    opEquals: 'Равно',
    opNotEquals: 'Не равно',
    opContains: 'Содержит',
    opGreater: 'Больше',
    opLess: 'Меньше',
    opRegex: 'Regex',

    // Input config
    inputType: 'Тип ввода',
    inputTypeText: 'Текст',
    inputTypeNumber: 'Число',
    inputTypeEmail: 'Email',
    inputTypePhone: 'Телефон',
    inputTypeSelect: 'Выбор',
    prompt: 'Вопрос',
    promptHint: 'Вопрос для пользователя',
    saveToVariable: 'Сохранить в переменную',
    timeout: 'Таймаут (секунды)',

    // Response config
    message: 'Сообщение',
    messageHint: 'Используйте {{переменная}} для динамики',
    markdown: 'Markdown',
    markdownHint: 'Форматированный текст',

    // Human config
    reason: 'Причина',
    reasonHint: 'Почему нужна помощь человека',
    systemMessage: 'Системное сообщение',
    systemMessageHint: 'Сообщение для пользователя',
    notifyAdmin: 'Уведомить админа',
    notifyAdminHint: 'Отправить уведомление о новом запросе',

    // API config
    method: 'Метод',
    url: 'URL',
    urlHint: 'Адрес API endpoint',
    body: 'Body (JSON)',
    bodyHint: 'Используйте {{переменная}} для динамики',

    // Knowledge config
    knowledgeBase: 'База знаний',
    selectKB: 'Выберите базу...',
    topK: 'Top K',
    topKHint: 'Количество документов',
    threshold: 'Порог',
    thresholdHint: 'Минимальная схожесть',

    // Extractor config
    inputVariable: 'Входная переменная',
    schema: 'Schema (JSON)',
    schemaHint: 'Структура полей для извлечения',

    // Start config
    trigger: 'Тип триггера',
    triggerMessage: 'При сообщении',
    triggerWebhook: 'Webhook',
    triggerScheduled: 'По расписанию',

    // Test panel
    testBot: 'Тестировать бота',
    typeMessage: 'Введите сообщение...',
    send: 'Отправить',

    // Errors
    errorLoadingBots: 'Ошибка загрузки ботов',
    errorCreatingBot: 'Ошибка создания бота',
    errorSavingFlow: 'Ошибка сохранения flow',
    errorUnknown: 'Неизвестная ошибка',

    // Login
    login: 'Логин',
    username: 'Имя пользователя',
    password: 'Пароль',
    loginButton: 'Войти',
    loginError: 'Неверный логин или пароль',
    loginSubtitle: 'Вход в Xanavi Platform',
    copyright: 'Xanavi AI Platform © 2024',

    // Node display texts
    triggerLabel: 'Триггер',
    onMessage: 'При сообщении',
    noMessageConfigured: 'Сообщение не настроено',
    enterPrompt: 'Введите вопрос...',
    saveTo: 'Сохранить в',
    type: 'Тип',
    nodeTrue: 'TRUE',
    nodeFalse: 'FALSE',
    testError: 'Ошибка: Не удалось получить ответ',
    input: 'Вход',
    noSchemaDefined: 'Схема не определена',
    more: 'ещё',
    userRequestedAssistance: 'Пользователь запросил помощь',

    // Editor page
    back: 'Назад',
    active: 'Активен',
    unsaved: 'Не сохранено',
    loading: 'Загрузка...',
    publishConfirm: 'Хотите опубликовать этого бота?',
    testChat: 'Тест чат',
    testBotDesc: 'Протестируйте бота',
    sendMessage: 'Отправьте сообщение',
    toTestBot: 'чтобы протестировать бота',
    typing: 'Печатает...',
    clear: 'Очистить',
    close: 'Закрыть',
    you: 'Вы',
    assistant: 'Ассистент',

    // Node library
    nodes: 'Ноды',
    dragAndDrop: 'Перетащите',
    searchNodes: 'Поиск нодов...',
    nothingFound: 'Ничего не найдено',
    dragToCanvas: 'Перетащите ноды на canvas',
    dropNodesHint: 'Перетащите ноды с левой панели',
    orConnectNodes: 'или соедините существующие',

    // Node config
    name: 'Название',
    remove: 'Удалить',

    // Instagram Runner
    runOnInstagram: 'Запустить в Instagram',
    instagramRunner: 'Instagram Runner',
    instagramRunnerWebAdb: 'Instagram Runner (WebADB)',
    selectDevice: 'Выберите устройство',
    noDevicesFound: 'Устройства не найдены',
    connectDevice: 'Подключите устройство через ADB',
    refreshDevices: 'Обновить',
    startBot: 'Запустить',
    stopBot: 'Остановить',
    botRunning: 'Бот работает',
    botPaused: 'Бот на паузе (15 мин)',
    botStopped: 'Бот остановлен',
    botWaiting: 'Ожидание',
    botError: 'Ошибка',
    botConnected: 'Подключен',
    botDisconnected: 'Не подключен',
    messagesSent: 'Отправлено сообщений',
    messagesSentShort: 'Отправлено',
    currentCycle: 'Текущий цикл',
    cycleShort: 'Цикл',
    startedAt: 'Запущен',
    lastActivity: 'Последняя активность',
    runningOn: 'Устройство',
    stopConfirm: 'Хотите остановить бота?',
    alreadyRunning: 'Бот уже запущен',
    deviceNotConnected: 'Устройство не подключено',
    phoneNotConnected: 'Телефон не подключен',
    connectPhoneDesc: 'Подключите Android телефон через USB и нажмите кнопку ниже',
    connectToPhone: 'Подключить телефон',
    usbDebuggingNote: '* Должна быть включена отладка по USB',
    disconnect: 'Отключить',
    webUsbNotSupported: 'WebUSB не поддерживается',
    webUsbNotSupportedDesc: 'Эта функция работает только в браузерах Chrome или Edge. Попробуйте использовать Chrome.',
    logs: 'Логи',
    logsPlaceholder: 'Логи появятся здесь...',

    // Common
    changeLanguage: 'Сменить язык',

    // Bot Settings
    settings: 'Настройки',
    botSettings: 'Настройки бота',
    instagramBotSettings: 'Настройки Instagram бота',

    // Documents (RAG)
    documents: 'Документы',
    documentsDesc: 'База знаний для RAG',
    uploadDocument: 'Загрузить документ',
    noDocuments: 'Нет документов',
    noDocumentsDesc: 'Загрузите PDF, DOCX или TXT файлы',
    dragDropFiles: 'Перетащите файлы сюда',
    orClickToUpload: 'или нажмите для загрузки',
    supportedFormats: 'PDF, DOCX, TXT (макс 25MB)',
    processing: 'Обработка...',
    processingDoc: 'Документ обрабатывается',
    completed: 'Готово',
    failed: 'Ошибка',
    chunks: 'чанков',
    tokens: 'токенов',
    deleteDocConfirm: 'Вы уверены, что хотите удалить этот документ?',
    uploadSuccess: 'Документ загружен',
    uploadError: 'Ошибка загрузки',

    responseOrder: 'Порядок ответов',
    priorityMode: 'Приоритетный режим',
    priorityModeDesc: 'Если отвеченный пользователь пишет снова — отвечает сразу, затем продолжает с остальными',
    sequentialMode: 'Последовательный режим',
    sequentialModeDesc: 'Отвечает на все непрочитанные сообщения по порядку, новые обрабатывает в конце',
    recommended: 'Рекомендуется',
    humanLikeTyping: 'Имитация набора',
    humanLikeTypingDesc: 'Естественная симуляция печати',
    typingDurationNote: 'Показывает "печатает..." 2-15 секунд в зависимости от длины сообщения',
    settingsSaveNote: 'Настройки сохраняются вместе с flow и загружаются автоматически при запуске бота',
  }
} as const;

export type TranslationKey = keyof typeof translations.uz;

// Get translation function
export function getTranslation(lang: Language, key: TranslationKey): string {
  return translations[lang][key] || key;
}

// Create a hook-friendly translation function
export function createT(lang: Language) {
  return (key: TranslationKey) => getTranslation(lang, key);
}
