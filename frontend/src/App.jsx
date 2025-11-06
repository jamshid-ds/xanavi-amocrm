import AppProvidersWrapper from './components/wrapper/AppProvidersWrapper';
import AppRouter from './routes/router';
import './assets/scss/style.scss';

// Disabled fake backend - using real FastAPI backend
// import configureFakeBackend from './helpers/fake-backend';
// configureFakeBackend();

function App() {
  return <>
      <AppProvidersWrapper>
        <AppRouter />
      </AppProvidersWrapper>
    </>;
}
export default App;