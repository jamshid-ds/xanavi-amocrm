import Footer from '@/components/layout/Footer';
import Cards from './components/Cards';
import Chart from './components/Chart';
import User from './components/User';
import PageTitle from '@/components/PageTitle';
import { useTranslation } from 'react-i18next';

const page = () => {
  const { t, i18n } = useTranslation();

  return <>
      <PageTitle subName="ROP AI" title={t('dashboard.title')} />
      <div key={i18n.language}>
        <Cards />
        <Chart />
        <User />
      </div>
      <Footer />
    </>;
};
export default page;