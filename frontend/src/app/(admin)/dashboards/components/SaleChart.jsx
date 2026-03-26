import ReactApexChart from 'react-apexcharts';
import { Card, CardBody, CardHeader, Col } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';

const SaleChart = () => {
  const { t } = useTranslation();

  const chartSeries = useMemo(() => [44.25, 52.68, 45.98], []);

  const SaleChartOptions = useMemo(() => ({
    chart: {
      height: 135,
      type: 'donut'
    },
    legend: {
      show: false
    },
    stroke: {
      width: 0
    },
    plotOptions: {
      pie: {
        donut: {
          size: '70%',
          labels: {
            show: false,
            total: {
              showAlways: true,
              show: true
            }
          }
        }
      }
    },
    labels: [t('dashboard.direct'), t('dashboard.affiliate'), t('dashboard.sponsored')],
    colors: ['#7e67fe', '#17c553', '#7942ed'],
    dataLabels: {
      enabled: false
    },
    responsive: [{
      breakpoint: 480,
      options: {
        chart: {
          width: 150
        }
      }
    }],
    fill: {
      type: 'gradient'
    }
  }), [t]);
  return <>
      <Col lg={4}>
        <Card>
          <CardHeader className=" d-flex align-items-center justify-content-between gap-2">
            <h4 className="card-title flex-grow-1 mb-0">{t('dashboard.salesByCategory')}</h4>
            <div>
              <button type="button" className="btn btn-sm btn-outline-light">
                {t('dashboard.all')}
              </button>
              <button type="button" className="btn btn-sm btn-outline-light">
                {t('dashboard.oneMonth')}
              </button>
              <button type="button" className="btn btn-sm btn-outline-light">
                {t('dashboard.sixMonths')}
              </button>
              <button type="button" className="btn btn-sm btn-outline-light active">
                {t('dashboard.oneYear')}
              </button>
            </div>
          </CardHeader>
          <CardBody>
            <div dir="ltr">
              <div id="conversions" className="apex-charts">
                <ReactApexChart height={180} options={SaleChartOptions} series={chartSeries} type="donut" />
              </div>
            </div>
            <div className="table-responsive mb-n1 mt-2">
              <table className="table table-nowrap table-borderless table-sm table-centered mb-0">
                <thead className="bg-light bg-opacity-50 thead-sm">
                  <tr>
                    <th className="py-1">{t('dashboard.category')}</th>
                    <th className="py-1">{t('dashboard.orders')}</th>
                    <th className="py-1">{t('dashboard.percentage')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{t('dashboard.grocery')}</td>
                    <td>187,232</td>
                    <td>
                      48.63%
                      <span className="badge badge-soft-success float-end">2.5% {t('dashboard.up')}</span>
                    </td>
                  </tr>
                  <tr>
                    <td>{t('dashboard.electronics')}</td>
                    <td>126,874</td>
                    <td>
                      36.08%
                      <span className="badge badge-soft-success float-end">8.5% {t('dashboard.up')}</span>
                    </td>
                  </tr>
                  <tr>
                    <td>{t('dashboard.other')}</td>
                    <td>90,127</td>
                    <td>
                      23.41%
                      <span className="badge badge-soft-danger float-end">10.98% {t('dashboard.down')}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            {/* end table-responsive*/}
          </CardBody>
        </Card>{' '}
        {/* end card*/}
      </Col>
    </>;
};
export default SaleChart;