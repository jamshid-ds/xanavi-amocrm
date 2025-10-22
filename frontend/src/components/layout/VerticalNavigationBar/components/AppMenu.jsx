import IconifyIcon from '@/components/wrapper/IconifyIcon';
import IconWrapper from '@/components/icons/IconWrapper';
import { findAllParent, findMenuItem, getMenuItemFromURL } from '@/helpers/Manu';
import clsx from 'clsx';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Collapse } from 'react-bootstrap';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Helper function to get translation key from menu item
const getTranslationKey = (item) => {
  const keyMap = {
    'menu': 'menu.menu',
    'dashboards': 'menu.dashboard',
    'dashboard': 'menu.dashboard',
    'calls': 'menu.calls',
    'columns': 'menu.columns',
    'auth': 'menu.auth',
    'sign-in': 'menu.signIn',
    'sign-up': 'menu.signUp',
    'reset-password': 'menu.resetPassword',
    'lock-screen': 'menu.lockScreen',
    'error-pages': 'menu.errorPages',
    '404-error': 'menu.404Error',
    'ui-kit': 'menu.uiKit',
    'base-ui': 'menu.baseUi',
    'apex': 'menu.apexCharts',
    'forms': 'menu.forms',
    'basic': 'menu.basicElement',
    'flat-picker': 'menu.flatpicker',
    'validation': 'menu.validation',
    'file-uploads': 'menu.fileUpload',
    'editors': 'menu.editors',
    'tables': 'menu.tables',
    'gridjs': 'menu.gridJs',
    'icons': 'menu.icons',
    'boxicons': 'menu.boxIcons',
    'solaricons': 'menu.solarIcons',
    'maps': 'menu.maps',
    'google': 'menu.googleMaps',
    'vector': 'menu.vectorMaps',
    'other': 'menu.other',
    'layouts': 'menu.layouts',
    'dark-sidenav': 'menu.darkSidenav',
    'dark-topnav': 'menu.darkTopnav',
    'small-sidenav': 'menu.smallSidenav',
    'hidden-sidenav': 'menu.hiddenSidenav',
    'dark-mode': 'menu.darkmode',
    'menu-items': 'menu.menuItem',
    ' Disable Item': 'menu.disableItem'
  };
  return keyMap[item.key] || item.label;
};

const MenuItemWithChildren = ({
  item,
  className,
  linkClassName,
  subMenuClassName,
  activeMenuItems,
  toggleMenu
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(activeMenuItems.includes(item.key));
  useEffect(() => {
    setOpen(activeMenuItems.includes(item.key));
  }, [activeMenuItems, item]);
  const toggleMenuItem = e => {
    e.preventDefault();
    const status = !open;
    setOpen(status);
    if (toggleMenu) toggleMenu(item, status);
    return false;
  };
  const getActiveClass = useCallback(item => {
    return activeMenuItems?.includes(item.key) ? 'active' : '';
  }, [activeMenuItems]);
  return <li className={className}>
      <div onClick={toggleMenuItem} aria-expanded={open} role="button" className={clsx(linkClassName)}>
        {item.icon && <span className="nav-icon">
            <IconWrapper icon={item.icon} />
          </span>}
        <span className="nav-text">{t(getTranslationKey(item))}</span>
        {!item.badge ? <IconifyIcon icon="bx:chevron-down" className="menu-arrow ms-auto" /> : <span className={`badge badge-pill text-end bg-${item.badge.variant}`}>{item.badge.text}</span>}
      </div>
      <Collapse in={open}>
        <div>
          <ul className={clsx(subMenuClassName)}>
            {(item.children || []).map((child, idx) => {
            return <Fragment key={child.key + idx}>
                  {child.children ? <MenuItemWithChildren item={child} linkClassName={clsx('nav-link ', getActiveClass(child))} activeMenuItems={activeMenuItems} className="sub-nav-item" subMenuClassName="nav sub-navbar-nav" toggleMenu={toggleMenu} /> : <MenuItem item={child} className="sub-nav-item" linkClassName={clsx('sub-nav-link', getActiveClass(child))} />}
                </Fragment>;
          })}
          </ul>
        </div>
      </Collapse>
    </li>;
};
const MenuItem = ({
  item,
  className,
  linkClassName
}) => {
  return <li className={className}>
      <MenuItemLink item={item} className={linkClassName} />
    </li>;
};
const MenuItemLink = ({
  item,
  className
}) => {
  const { t } = useTranslation();
  return <Link to={item.url ?? ''} target={item.target} className={clsx(className, {
    disabled: item.isDisabled
  })}>
      {item.icon && <span className="nav-icon">
          <IconWrapper icon={item.icon} />
        </span>}
      <span className="nav-text ">{t(getTranslationKey(item))}</span>
      {item.badge && <span className={`badge badge-pill text-end bg-${item.badge.variant}`}>{item.badge.text}</span>}
    </Link>;
};
const AppMenu = ({
  menuItems
}) => {
  const { t } = useTranslation();
  const {
    pathname
  } = useLocation();
  const [activeMenuItems, setActiveMenuItems] = useState([]);
  const toggleMenu = (menuItem, show) => {
    if (show) setActiveMenuItems([menuItem.key, ...findAllParent(menuItems, menuItem)]);
  };
  const getActiveClass = useCallback(item => {
    return activeMenuItems?.includes(item.key) ? 'active' : '';
  }, [activeMenuItems]);
  const activeMenu = useCallback(() => {
    const trimmedURL = pathname?.replace('', '');
    const matchingMenuItem = getMenuItemFromURL(menuItems, trimmedURL);
    if (matchingMenuItem) {
      const activeMt = findMenuItem(menuItems, matchingMenuItem.key);
      if (activeMt) {
        setActiveMenuItems([activeMt.key, ...findAllParent(menuItems, activeMt)]);
      }
      setTimeout(() => {
        const activatedItem = document.querySelector(`#leftside-menu-container .simplebar-content a[href="${trimmedURL}"]`);
        if (activatedItem) {
          const simplebarContent = document.querySelector('#leftside-menu-container .simplebar-content-wrapper');
          if (simplebarContent) {
            const offset = activatedItem.offsetTop - window.innerHeight * 0.4;
            scrollTo(simplebarContent, offset, 600);
          }
        }
      }, 400);

      // scrollTo (Left Side Bar Active Menu)
      const easeInOutQuad = (t, b, c, d) => {
        t /= d / 2;
        if (t < 1) return c / 2 * t * t + b;
        t--;
        return -c / 2 * (t * (t - 2) - 1) + b;
      };
      const scrollTo = (element, to, duration) => {
        const start = element.scrollTop,
          change = to - start,
          increment = 20;
        let currentTime = 0;
        const animateScroll = function () {
          currentTime += increment;
          const val = easeInOutQuad(currentTime, start, change, duration);
          element.scrollTop = val;
          if (currentTime < duration) {
            setTimeout(animateScroll, increment);
          }
        };
        animateScroll();
      };
    }
  }, [pathname, menuItems]);
  useEffect(() => {
    if (menuItems && menuItems.length > 0) activeMenu();
  }, [activeMenu, menuItems]);
  return <ul className="navbar-nav " id="navbar-nav" style={{
    textTransform: 'capitalize'
  }}>
      {(menuItems || []).map((item, idx) => {
      return <Fragment key={item.key + idx}>
            {item.isTitle ? <li className={clsx('menu-title')}>{t(getTranslationKey(item))}</li> : <>
                {item.children ? <MenuItemWithChildren item={item} toggleMenu={toggleMenu} className="nav-item" linkClassName={clsx('nav-link', getActiveClass(item))} subMenuClassName="nav sub-navbar-nav" activeMenuItems={activeMenuItems} /> : <MenuItem item={item} linkClassName={clsx('nav-link', getActiveClass(item))} className="nav-item " />}
              </>}
          </Fragment>;
    })}
    </ul>;
};
export default AppMenu;