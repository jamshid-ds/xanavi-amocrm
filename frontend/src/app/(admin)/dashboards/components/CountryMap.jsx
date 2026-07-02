import WorldVectorMap from '@/components/VectorMap/WorldMap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Card, CardBody, CardHeader, Col, Dropdown, DropdownItem, DropdownMenu, DropdownToggle } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';

const CountryMap = () => {
  const { t } = useTranslation();
  const salesLocationOptions = {
    map: 'world',
    zoomOnScroll: true,
    zoomButtons: false,
    markersSelectable: true,
    markers: [{
      name: 'Canada',
      coords: [56.1304, -106.3468]
    }, {
      name: 'Brazil',
      coords: [-14.235, -51.9253]
    }, {
      name: 'Russia',
      coords: [61, 105]
    }, {
      name: 'China',
      coords: [35.8617, 104.1954]
    }, {
      name: 'United States',
      coords: [37.0902, -95.7129]
    }],
    markerStyle: {
      initial: {
        fill: '#7f56da'
      },
      selected: {
        fill: '#1bb394'
      }
    },
    labels: {
      markers: {}
    },
    regionStyle: {
      initial: {
        fill: 'rgba(169,183,197, 0.3)',
        fillOpacity: 1
      }
    }
  };
  return <>
      <Col lg={4}>
        <Card className=" card-height-100">
          <CardHeader className="d-flex  justify-content-between align-items-center border-bottom border-dashed">
            <h4 className="card-title mb-0">{t('dashboard.sessionsByCountry')}</h4>
            <Dropdown>
              <DropdownToggle variant="secondary" className=" btn btn-sm btn-outline-light content-none">
                {t('dashboard.viewData')} <IconifyIcon icon="bx:bx-chevron-down" style={{
                marginLeft: '4px',
                fontSize: '12px'
              }} />
              </DropdownToggle>
              <DropdownMenu className=" dropdown-menu-end">
                <DropdownItem href="">{t('dashboard.download')}</DropdownItem>
                <DropdownItem href="">{t('common.export')}</DropdownItem>
                <DropdownItem href="">{t('common.import')}</DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </CardHeader>
          <CardBody className="pt-0">
            <div id="world-map-markers" className="mt-3" style={{
            height: '232px'
          }}>
              <WorldVectorMap height="225px" width="100%" options={salesLocationOptions} />
            </div>
          </CardBody>
        </Card>
      </Col>
    </>;
};
export default CountryMap;