import { Card, Row, Col, Table, Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Link } from 'react-router-dom';
import './responsive.css'; // Mobile responsive styles

// Demo data from screenshot - Calls evaluation
const callsData = [
  {
    id: 'c101',
    date: '2025-10-09',
    manager: 'Jamshid',
    language: 'RU',
    c: 51,
    e: 34,
    s: 44,
    silPercentage: 12,
    ovrlPercentage: 5,
    pace: 135,
    next: 'Да',
  },
  {
    id: 'c102',
    date: '2025-10-09',
    manager: 'Aziza',
    language: 'UZ',
    c: 34,
    e: 25,
    s: 30,
    silPercentage: 6,
    ovrlPercentage: 9,
    pace: 175,
    next: 'Нет',
  },
  {
    id: 'c103',
    date: '2025-10-10',
    manager: 'Jamshid',
    language: 'MIX',
    c: 60,
    e: 37,
    s: 51,
    silPercentage: 10,
    ovrlPercentage: 4,
    pace: 140,
    next: 'Да',
  },
  {
    id: 'c104',
    date: '2025-10-10',
    manager: 'Ulugbek',
    language: 'RU',
    c: 48,
    e: 36,
    s: 43,
    silPercentage: 18,
    ovrlPercentage: 6,
    pace: 120,
    next: 'Да',
  },
  {
    id: 'c105',
    date: '2025-10-10',
    manager: 'Aziza',
    language: 'RU',
    c: 26,
    e: 20,
    s: 24,
    silPercentage: 25,
    ovrlPercentage: 11,
    pace: 190,
    next: 'Нет',
  },
];

const getScoreColor = (value, type) => {
  if (type === 's') {
    if (value >= 40) return 'danger';
    if (value >= 30) return 'warning';
    return 'success';
  }
  if (type === 'sil' || type === 'ovrl') {
    if (value >= 15) return 'danger';
    if (value >= 10) return 'warning';
    return 'success';
  }
  return 'secondary';
};

export default function CallsEvaluationPage() {
  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="mb-0">Звонки (оценка 3 & 4, авто-метрики речи)</h4>
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <Link to="/dashboards">Dashboard</Link>
              </li>
              <div className="mx-1" style={{ height: 24 }}>
                <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
              </div>
              <li className="breadcrumb-item active">Звонки</li>
            </ol>
          </div>
        </Col>
      </Row>

      <Row className="mb-4">
        <Col xs={12}>
          <Card>
            <Card.Header className="d-flex justify-content-between align-items-center">
              <h4 className="header-title mb-0">5 шт.</h4>
            </Card.Header>
            <Card.Body>
              <div className="table-responsive">
                <Table striped bordered hover>
                  <thead>
                    <tr>
                      <th>Дата</th>
                      <th>ID</th>
                      <th>Менеджер</th>
                      <th>Язык</th>
                      <th>C</th>
                      <th>E</th>
                      <th>S</th>
                      <th>Sil%</th>
                      <th>Ovrl%</th>
                      <th>Pace</th>
                      <th>Next</th>
                      <th>Действия</th>
                    </tr>
                  </thead>
                  <tbody>
                    {callsData.map((call) => (
                      <tr key={call.id}>
                        <td>{call.date}</td>
                        <td>{call.id}</td>
                        <td>{call.manager}</td>
                        <td>
                          <Badge bg="secondary">{call.language}</Badge>
                        </td>
                        <td>{call.c}</td>
                        <td>{call.e}</td>
                        <td>
                          <Badge bg={getScoreColor(call.s, 's')}>
                            {call.s}
                          </Badge>
                        </td>
                        <td>
                          <Badge bg={getScoreColor(call.silPercentage, 'sil')}>
                            {call.silPercentage}%
                          </Badge>
                        </td>
                        <td>
                          <Badge bg={getScoreColor(call.ovrlPercentage, 'ovrl')}>
                            {call.ovrlPercentage}%
                          </Badge>
                        </td>
                        <td>{call.pace}</td>
                        <td>{call.next}</td>
                        <td>
                          <div className="d-flex gap-1">
                            <Button variant="outline-primary" size="sm">
                              <IconifyIcon icon="bx:play-circle" />
                            </Button>
                            <Button variant="primary" size="sm">
                              Рубрика
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* Coach plan section */}
      <Row>
        <Col xs={12}>
          <Card>
            <Card.Header>
              <h4 className="header-title">Коуч-план на неделю</h4>
            </Card.Header>
            <Card.Body>
              <ul className="list-unstyled">
                <li className="mb-2">
                  <IconifyIcon icon="bx:check-circle" className="text-success me-2" />
                  Ролевая: возражение про мастер-аккаунт — формула «демо + пункт в договоре»
                </li>
                <li className="mb-2">
                  <IconifyIcon icon="bx:check-circle" className="text-success me-2" />
                  Скрипт закрытия: две альтернативы времени + SMS с чек-листом
                </li>
                <li className="mb-2">
                  <IconifyIcon icon="bx:check-circle" className="text-success me-2" />
                  Тех-блок: SIM/APN/модем/OTA-риски — мини-шпаргалка
                </li>
                <li className="mb-2">
                  <IconifyIcon icon="bx:check-circle" className="text-success me-2" />
                  Анализ 3 звонков: Silence/Overlap/Pace в коридоре
                </li>
              </ul>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </>
  );
}
