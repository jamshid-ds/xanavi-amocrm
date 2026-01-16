import { useState, useEffect, useMemo, useCallback } from 'react';
import { Modal, Button, Badge, Alert } from 'react-bootstrap';
import { testColumn, getColumns } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const TestResultsModal = ({ show, onHide, column }) => {
  const { t } = useTranslation();
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [columns, setColumns] = useState([]);

  // Fetch columns for mention highlighting
  useEffect(() => {
    const fetchColumns = async () => {
      try {
        const data = await getColumns();
        setColumns(data);
      } catch (error) {
        console.error('Error fetching columns:', error);
      }
    };
    fetchColumns();
  }, []);

  useEffect(() => {
    if (show && column) {
      runTest();
    }
  }, [show, column]);

  const runTest = async () => {
    if (!column) return;

    try {
      setLoading(true);
      const data = await testColumn(column.id);
      console.log('Test results:', data);
      setResults(data);
    } catch (error) {
      console.error('Error testing column:', error);
      alert('Failed to test column: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  // Helper function to remove mention tags from text
  const removeMentionTags = useCallback((text) => {
    return text.replace(/<<<[^>]+>>>(.+?)<<<\/[^>]+>>>/g, '$1');
  }, []);

  // Render message text with mention highlights
  const renderMessageWithHighlights = useCallback((message) => {
    const mentions = Array.isArray(message.mentions) ? message.mentions : [];
    if (mentions.length === 0) {
      return message.text;
    }

    const parts = [];
    let lastIndex = 0;

    // Sort mentions by start index
    const sortedMentions = [...mentions].sort((a, b) => a.startIndex - b.startIndex);

    sortedMentions.forEach((mention, idx) => {
      // Add text before mention
      const beforeText = message.originalText.substring(lastIndex, mention.startIndex);
      if (beforeText) {
        parts.push(<span key={`text-${idx}`}>{removeMentionTags(beforeText)}</span>);
      }

      // Add highlighted mention
      parts.push(
        <span
          key={`mention-${idx}`}
          style={{
            backgroundColor: mention.color + '50', // 50 = 30% alpha (more visible)
            borderRadius: '4px',
            padding: '2px 6px',
            fontWeight: '500'
          }}
          title={`${mention.columnName}: ${mention.text}`}
        >
          {mention.text}
        </span>
      );

      lastIndex = mention.endIndex;
    });

    // Add remaining text
    const afterText = message.originalText.substring(lastIndex);
    if (afterText) {
      parts.push(<span key="text-end">{removeMentionTags(afterText)}</span>);
    }

    return <>{parts}</>;
  }, [removeMentionTags]);

  // Parse transcription into operator/client messages
  const parseTranscription = useMemo(() => {
    return (transcription) => {
      if (!transcription) return [];

      const trimmed = transcription.trim();

      // Helper to determine speaker role
      const getSpeakerRole = (speaker) => {
        const operatorNames = ['Operator', 'Оператор', 'Менеджер', 'Manager', 'Бот', 'Bot'];
        const clientNames = ['Client', 'Клиент'];

        if (operatorNames.includes(speaker)) {
          return 'operator';
        }
        if (clientNames.includes(speaker)) {
          return 'client';
        }
        return 'operator'; // Default to operator
      };

      // Helper function to extract mentions from text
      const extractMentions = (text) => {
        const mentions = [];
        // Match <<<ColumnName>>>text<<</ColumnName>>> (3 < in both tags)
        const mentionPattern = /<<<([^>]+)>>>(.+?)<<<\/\1>>>/g;
        let match;

        while ((match = mentionPattern.exec(text)) !== null) {
          const columnName = match[1];
          const mentionText = match[2];
          const startIndex = match.index;
          const endIndex = match.index + match[0].length;

          // Find column info
          const col = columns.find(c => c.column_name === columnName);

          mentions.push({
            columnName,
            text: mentionText,
            startIndex,
            endIndex,
            fullMatch: match[0],
            color: col?.color || '#3b82f6',
            icon: col?.icon || 'solar:tag-outline'
          });
        }

        return mentions;
      };

      // Helper function to remove mention tags from text
      const removeMentionTagsLocal = (text) => {
        // Remove <<<ColumnName>>>text<<</ColumnName>>> tags, keep only text
        return text.replace(/<<<[^>]+>>>(.+?)<<<\/[^>]+>>>/g, '$1');
      };

      // FORMAT 1: List of dicts - [{'speaker': 'Оператор', 'time': '00:19-00:21', 'text': 'Alo.'}, ...]
      if (trimmed.startsWith('[')) {
        try {
          const jsonData = JSON.parse(trimmed.replace(/'/g, '"'));
          const messages = jsonData.map(item => ({
            speaker: getSpeakerRole(item.speaker),
            text: item.text || '',
            timestamp: item.time ? `(${item.time})` : null
          }));

          // Extract mentions and clean text
          return messages.map(msg => {
            const mentions = extractMentions(msg.text);
            const cleanText = removeMentionTagsLocal(msg.text);
            return {
              ...msg,
              text: cleanText,
              originalText: msg.text,
              mentions: mentions
            };
          });
        } catch (e) {
          console.error('Failed to parse list format:', e);
        }
      }

      // FORMAT 2: Dict format - {'Оператор': ['(00:23-00:24) text', ...], 'Клиент': [...]}
      if (trimmed.startsWith('{')) {
        try {
          const jsonData = JSON.parse(trimmed.replace(/'/g, '"'));

          const operatorMessages = jsonData['Operator'] || jsonData['Оператор'] || jsonData['Менеджер'] || jsonData['Manager'] || jsonData['Бот'] || jsonData['Bot'] || [];
          const clientMessages = jsonData['Client'] || jsonData['Клиент'] || [];

          const parseMessage = (text, speaker) => {
            const match = text.match(/^\(([^)]+)\)\s*(.*)$/);
            if (match) {
              return {
                speaker: speaker,
                text: match[2],
                timestamp: `(${match[1]})`,
                time: match[1]
              };
            }
            return {
              speaker: speaker,
              text: text,
              timestamp: null,
              time: '00:00-00:00'
            };
          };

          const allMessages = [
            ...operatorMessages.map(msg => parseMessage(msg, 'operator')),
            ...clientMessages.map(msg => parseMessage(msg, 'client'))
          ];

          // Sort by time
          allMessages.sort((a, b) => {
            const timeA = a.time.split('-')[0];
            const timeB = b.time.split('-')[0];
            return timeA.localeCompare(timeB);
          });

          // Extract mentions and clean text
          return allMessages.map(msg => {
            const mentions = extractMentions(msg.text);
            const cleanText = removeMentionTagsLocal(msg.text);
            return {
              ...msg,
              text: cleanText,
              originalText: msg.text,
              mentions: mentions
            };
          });
        } catch (e) {
          console.error('Failed to parse dict format:', e);
        }
      }

      // FORMAT 3: Plaintext - "Оператор (00:10-00:12): text\nКлиент (00:12-00:16): text"
      const lines = trimmed.split('\n');
      const messages = [];
      let currentSpeaker = null;
      let currentText = [];
      let currentTimestamp = null;

      lines.forEach(line => {
        const trimmedLine = line.trim();
        if (!trimmedLine) return;

        const operatorMatch = trimmedLine.match(/^(Operator|Оператор|Менеджер|Manager|Бот|Bot)\s*(\([^\)]+\))\s*:\s*(.*)$/);
        const clientMatch = trimmedLine.match(/^(Client|Клиент)\s*(\([^\)]+\))\s*:\s*(.*)$/);

        if (operatorMatch) {
          if (currentSpeaker && currentText.length > 0) {
            messages.push({
              speaker: currentSpeaker,
              text: currentText.join(' '),
              timestamp: currentTimestamp
            });
          }
          currentSpeaker = 'operator';
          currentTimestamp = operatorMatch[2] ? operatorMatch[2].trim() : null;
          currentText = [operatorMatch[3]];
        } else if (clientMatch) {
          if (currentSpeaker && currentText.length > 0) {
            messages.push({
              speaker: currentSpeaker,
              text: currentText.join(' '),
              timestamp: currentTimestamp
            });
          }
          currentSpeaker = 'client';
          currentTimestamp = clientMatch[2] ? clientMatch[2].trim() : null;
          currentText = [clientMatch[3]];
        } else {
          currentText.push(trimmedLine);
        }
      });

      if (currentSpeaker && currentText.length > 0) {
        messages.push({
          speaker: currentSpeaker,
          text: currentText.join(' '),
          timestamp: currentTimestamp
        });
      }

      if (messages.length > 0) {
        // Extract mentions from all messages and clean text
        return messages.map(msg => {
          const mentions = extractMentions(msg.text);
          const cleanText = removeMentionTagsLocal(msg.text);

          return {
            ...msg,
            text: cleanText,
            originalText: msg.text,
            mentions: mentions
          };
        });
      }

      // Fallback for unknown format
      return [{ speaker: 'operator', text: transcription, timestamp: null, originalText: transcription, mentions: [] }];
    };
  }, [columns]);

  if (!column) return null;

  return (
    <Modal
      show={show}
      onHide={onHide}
      size="xl"
      dialogClassName="modal-fullwidth"
    >
      <Modal.Header closeButton>
        <Modal.Title>{t('columns.testResultsTitle')} {getColumnTitle(column, t)}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <style>{`
          .modal-fullwidth {
            max-width: 98vw !important;
            width: 98vw !important;
          }
          .modal-fullwidth .modal-content {
            border-radius: 16px;
          }
        `}</style>
        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('columns.testing')}</span>
            </div>
            <p className="mt-2">{t('columns.testingMessage')}</p>
          </div>
        ) : results ? (
          <>
            {/* Field info shown once at top */}
            <Alert variant="info" className="mb-3">
              <strong>{t('columns.columnLabel')}</strong> {getColumnTitle(column, t)} ({column.data_type})
              <br />
              <strong>{t('columns.instruction')}</strong> {column.description}
            </Alert>

            {results.test_calls && results.test_calls.length === 0 ? (
              <Alert variant="warning">{t('columns.noCallsFound')}</Alert>
            ) : (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '16px',
                height: '600px'
              }}>
                {results.test_calls?.map((test, idx) => {
                  const messages = parseTranscription(test.transcription);

                  return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '12px',
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                        overflow: 'hidden'
                      }}
                    >
                      {/* Fixed header: Test result at top */}
                      <div style={{
                        padding: '16px',
                        paddingBottom: '12px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                        flexShrink: 0
                      }}>
                        <div className="d-flex justify-content-between align-items-start mb-2">
                          <div>
                            <strong style={{ fontSize: 'var(--font-size-base)' }}>
                              {t('columns.call')} №{test.call_id}
                            </strong>
                            {test.phone_number && (
                              <div className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                                {test.phone_number}
                              </div>
                            )}
                          </div>
                          <Badge bg={test.confidence > 0.7 ? 'success' : test.confidence > 0.4 ? 'warning' : 'danger'}>
                            {(test.confidence * 100).toFixed(0)}%
                          </Badge>
                        </div>

                        <div style={{
                          backgroundColor: 'rgba(255, 255, 255, 0.05)',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          marginTop: '8px'
                        }}>
                          <div style={{ fontSize: 'var(--font-size-xs)', color: 'rgba(255, 255, 255, 0.6)', marginBottom: '4px' }}>
                            {t('columns.extractedValue')}
                          </div>
                          <code style={{
                            fontSize: 'var(--font-size-sm)',
                            color: 'var(--bs-body-color)',
                            wordBreak: 'break-word'
                          }}>
                            {test.extracted_value !== null && test.extracted_value !== undefined
                              ? String(test.extracted_value)
                              : 'null'}
                          </code>
                        </div>
                      </div>

                      {/* Scrollable chat transcription */}
                      <div style={{
                        flex: 1,
                        overflowY: 'auto',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px'
                      }}>
                        {messages.length > 0 ? (
                          messages.map((message, msgIdx) => (
                            <div
                              key={msgIdx}
                              style={{
                                display: 'flex',
                                gap: '8px',
                                fontSize: 'var(--font-size-sm)'
                              }}
                            >
                              {/* Timestamp */}
                              {message.timestamp && (
                                <div style={{
                                  fontSize: 'var(--font-size-xs)',
                                  color: 'rgba(255, 255, 255, 0.4)',
                                  minWidth: '80px',
                                  flexShrink: 0
                                }}>
                                  {message.timestamp.replace(/[()]/g, '')}
                                </div>
                              )}

                              {/* Speaker and Text */}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{
                                  fontSize: 'var(--font-size-xs)',
                                  fontWeight: '600',
                                  color: message.speaker === 'operator' ? '#BEFF1D' : '#3b82f6',
                                  marginBottom: '2px'
                                }}>
                                  {message.speaker === 'operator' ? t('calls.operator') : t('calls.caller')}
                                </div>
                                <div style={{
                                  fontSize: 'var(--font-size-sm)',
                                  color: 'var(--bs-body-color)',
                                  lineHeight: '1.4',
                                  wordBreak: 'break-word'
                                }}>
                                  {renderMessageWithHighlights(message)}
                                </div>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                            {t('calls.noTranscription')}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onHide}>
          {t('columns.close')}
        </Button>
        <Button variant="primary" onClick={runTest} disabled={loading}>
          {t('columns.retest')}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default TestResultsModal;
