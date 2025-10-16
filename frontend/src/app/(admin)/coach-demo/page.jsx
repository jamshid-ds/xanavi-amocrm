import { useState } from 'react';
import { Card, Row, Col, Form, Button, ProgressBar } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Link } from 'react-router-dom';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts';

// Demo data - Trend C/E/S by dates
const trendData = [
  { date: '2025-10-09', C: 51, E: 34, S: 44 },
  { date: '2025-10-09', C: 34, E: 25, S: 30 },
  { date: '2025-10-10', C: 60, E: 37, S: 51 },
  { date: '2025-10-10', C: 48, E: 36, S: 43 },
  { date: '2025-10-10', C: 26, E: 20, S: 24 },
];

// Demo data - Manager leaders (average C/E/S)
const managerData = [
  { manager: 'Jamshid', C: 47, E: 56, S: 37 },
  { manager: 'Aziza', C: 25, E: 28, S: 22 },
  { manager: 'Ulugbek', C: 43, E: 48, S: 36 },
];

export default function CoachDemoPage() {
  const [searchId, setSearchId] = useState('');
  const [language, setLanguage] = useState('Все');
  const [manager, setManager] = useState('Все');

  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="mb-0">Dashboard</h4>
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <Link to="/dashboards">Dashboard</Link>
              </li>
              <div className="mx-1" style={{ height: 24 }}>
                <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
              </div>
              <li className="breadcrumb-item active">Анализ звонков</li>
            </ol>
          </div>
        </Col>
      </Row>

      {/* Filters */}
      <Row className="mb-3">
        <Col xs={12}>
          <Card>
            <Card.Body>
              <Row className="g-3 align-items-end">
                <Col md={4}>
                  <Form.Label>Поиск по ID звонка</Form.Label>
                  <Form.Control
                    type="text"
                    placeholder="например, c103"
                    value={searchId}
                    onChange={(e) => setSearchId(e.target.value)}
                  />
                </Col>
                <Col md={3}>
                  <Form.Label>Язык</Form.Label>
                  <Form.Select value={language} onChange={(e) => setLanguage(e.target.value)}>
                    <option>Все</option>
                    <option>RU</option>
                    <option>UZ</option>
                    <option>MIX</option>
                  </Form.Select>
                </Col>
                <Col md={3}>
                  <Form.Label>Менеджер</Form.Label>
                  <Form.Select value={manager} onChange={(e) => setManager(e.target.value)}>
                    <option>Все</option>
                    <option>Jamshid</option>
                    <option>Aziza</option>
                    <option>Ulugbek</option>
                  </Form.Select>
                </Col>
                <Col md={2}>
                  <Button variant="primary" className="w-100">
                    <IconifyIcon icon="bx:filter" className="me-1" />
                    Применить
                  </Button>
                </Col>
              </Row>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Metric Cards */}
      <Row className="mb-4">
        {/* Total Score Card */}
        <Col lg={3} md={6}>
          <Card>
            <Card.Body>
              <div className="text-muted mb-2">Итоговый балл</div>
              <h2 className="mb-0">
                <span style={{ color: '#dc3545', fontSize: '2.5rem', fontWeight: 'bold' }}>38</span>
                <span className="text-muted" style={{ fontSize: '1.2rem' }}>/100</span>
              </h2>
              <div className="mt-3">
                <div className="text-danger fw-bold mb-1">Грейд: F</div>
                <ProgressBar
                  now={38}
                  variant="dark"
                  style={{ height: '8px' }}
                />
              </div>
            </Card.Body>
          </Card>
        </Col>

        {/* Communication Card */}
        <Col lg={3} md={6}>
          <Card>
            <Card.Body>
              <div className="text-muted mb-2">Коммуникация (C)</div>
              <h2 className="mb-0">
                <span style={{ fontSize: '2.5rem', fontWeight: 'bold' }}>44</span>
                <span className="text-muted" style={{ fontSize: '1.2rem' }}>/100</span>
              </h2>
              <div className="mt-3">
                <small className="text-muted">
                  Структура, ясность, возражения, закрытие, речевая аналитика
                </small>
              </div>
            </Card.Body>
          </Card>
        </Col>

        {/* Expertise Card */}
        <Col lg={3} md={6}>
          <Card>
            <Card.Body>
              <div className="text-muted mb-2">Экспертиза (E)</div>
              <h2 className="mb-0">
                <span style={{ fontSize: '2.5rem', fontWeight: 'bold' }}>30</span>
                <span className="text-muted" style={{ fontSize: '1.2rem' }}>/100</span>
              </h2>
              <div className="mt-3">
                <small className="text-muted">
                  Факты, техграмотность, ожидания, этика
                </small>
              </div>
            </Card.Body>
          </Card>
        </Col>

        {/* Auto-metrics Card */}
        <Col lg={3} md={6}>
          <Card>
            <Card.Body>
              <div className="text-muted mb-2">Авто-метрики речи (средние)</div>
              <Row className="mt-3">
                <Col xs={4}>
                  <div className="text-center">
                    <div className="fw-bold">Silence</div>
                    <div className="text-muted">14%</div>
                  </div>
                </Col>
                <Col xs={4}>
                  <div className="text-center">
                    <div className="fw-bold">Overlap</div>
                    <div className="text-muted">7%</div>
                  </div>
                </Col>
                <Col xs={4}>
                  <div className="text-center">
                    <div className="fw-bold">Pace</div>
                    <div className="text-muted">152 сл/мин</div>
                  </div>
                </Col>
              </Row>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Charts */}
      <Row>
        {/* Trend Chart */}
        <Col lg={6}>
          <Card>
            <Card.Header>
              <h4 className="header-title mb-0">Тренд C/E/S по датам</h4>
            </Card.Header>
            <Card.Body>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="C" stroke="#8884d8" name="C" />
                  <Line type="monotone" dataKey="E" stroke="#82ca9d" name="E" />
                  <Line type="monotone" dataKey="S" stroke="#ffc658" name="S" />
                </LineChart>
              </ResponsiveContainer>
            </Card.Body>
          </Card>
        </Col>

        {/* Manager Leaders Chart */}
        <Col lg={6}>
          <Card>
            <Card.Header>
              <h4 className="header-title mb-0">Лидеры по менеджерам (средние C/E/S)</h4>
            </Card.Header>
            <Card.Body>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={managerData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="manager" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="C" fill="#000000" name="C" />
                  <Bar dataKey="E" fill="#333333" name="E" />
                  <Bar dataKey="S" fill="#666666" name="S" />
                </BarChart>
              </ResponsiveContainer>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </>
  );
}
