import DarkLogo from '@/assets/images/logo-dark.png';
import LightLogo from '@/assets/images/logo-light.png';
import TextFormInput from '@/components/from/TextFormInput';
import PasswordFormInput from '@/components/from/PasswordFormInput';
import { useEffect } from 'react';
import { Card, CardBody, Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import useSignIn from '../useSignIn';
const SignIn = () => {
  useEffect(() => {
    document.body.classList.add('authentication-bg');
    return () => {
      document.body.classList.remove('authentication-bg');
    };
  }, []);
  const {
    loading,
    login,
    control
  } = useSignIn();
  return <div className="">
      <div className="account-pages py-5">
        <div className="container">
          <Row className="justify-content-center">
            <Col md={6} lg={5}>
              <Card className="border-0 shadow-lg">
                <CardBody className="p-5">
                  <div className="text-center">
                    <h2 className="fw-bold mb-4" style={{ fontSize: '2.5rem', color: '#6366f1' }}>ROP AI</h2>
                    <h4 className="fw-bold text-dark mb-2">Welcome Back!</h4>
                    <p className="text-muted">Sign in to your account to continue</p>
                  </div>
                  <form onSubmit={login} className="mt-4" autoComplete="off">
                    <div className="mb-3">
                      <TextFormInput control={control} name="username" placeholder="Enter your username" className="form-control" label="Username" containerClass="mb-3" />
                    </div>
                    <div className="mb-3">
                      <PasswordFormInput control={control} name="password" placeholder="Enter your password" className="form-control" label="Password" containerClass="mb-3" />
                    </div>

                    <div className="form-check mb-3">
                      <input type="checkbox" className="form-check-input" id="remember-me" />
                      <label className="form-check-label" htmlFor="remember-me">
                        Remember me
                      </label>
                    </div>
                    <div className="d-grid">
                      <button disabled={loading} className="btn btn-dark btn-lg fw-medium" type="submit">
                        Sign In
                      </button>
                    </div>
                  </form>
                </CardBody>
              </Card>
              <p className="text-center mt-4 text-white text-opacity-50">
                Don't have an account?&nbsp;
                <Link to="/auth/sign-up" className="text-decoration-none text-white fw-bold">
                  Sign Up
                </Link>
              </p>
              <p className="text-center text-white text-opacity-50">
                <Link to="/auth/demo-sign-up" className="text-decoration-none text-warning fw-bold">
                  Try Demo Mode
                </Link>
                &nbsp;(No AmoCRM required)
              </p>
            </Col>
          </Row>
        </div>
      </div>
    </div>;
};
export default SignIn;