import React from "react";
import Button from "@components/Button";
import Coins from "@components/Coins";
import Navigation from "@components/Navigation";
import Title from "@components/Title";
import styles from "./Header.module.css";

interface HeaderConfig {
    navigation?: boolean;
    title?: string;
    // Overrides the default blue title colour (the Merchant uses grey).
    titleColor?: string;
    // Optional controls rendered in the header, to the right of the title (e.g.
    // the Merchant's Buy/Sell toggle). Reads its own state from the store.
    headerControls?: React.FC;
    close?: boolean;
    // Shows the player's coin balance beside the close button, so shops and the
    // inventory (where items are bought/sold) always show the wallet.
    coins?: boolean;
}

interface HeaderProps {
    config?: HeaderConfig;
    toggleUi: () => void;
}

const Header: React.FC<HeaderProps> = ({ config, toggleUi }) => {
    const {
        navigation,
        title,
        titleColor,
        headerControls: HeaderControls,
        close,
        coins,
    } = config || {};

    // Floated right after the close button, so it sits just left of the X.
    const wallet = coins && (
        <div className={styles.coins}>
            <Coins data-testid="header-coins" />
        </div>
    );

    if (navigation) {
        return (
            <>
                <Navigation />
                <div className={styles.closeButton}>
                    <Button text="X" onClick={() => toggleUi()} />
                </div>
                {wallet}
            </>
        );
    } else {
        return (
            <>
                <Title text={title || ""} color={titleColor} />
                {HeaderControls && (
                    <div className={styles.headerControls}>
                        <HeaderControls />
                    </div>
                )}
                <div className={styles.closeButton}>
                    {close && <Button text="X" onClick={() => toggleUi()} />}
                </div>
                {wallet}
            </>
        );
    }
};

export default Header;
