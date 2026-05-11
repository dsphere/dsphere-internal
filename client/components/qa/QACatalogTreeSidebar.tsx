import React from 'react';
import ProductCatalogTreeSideBar, {
    type ProductCatalogTreeSelection,
    type ProductCatalogTreeSideBarProps,
} from '../uicontrols/ProductCatalogTreeSideBar';

export type CatalogTreeSelection = ProductCatalogTreeSelection;
export type QACatalogTreeSidebarProps = ProductCatalogTreeSideBarProps;

const QACatalogTreeSidebar: React.FC<QACatalogTreeSidebarProps> = (props) => {
    return (
        <div className="qa-catalog-tree-sidebar">
            <ProductCatalogTreeSideBar {...props} />
        </div>
    );
};

export default QACatalogTreeSidebar;
