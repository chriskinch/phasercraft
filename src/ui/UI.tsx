import React, { createContext } from "react";
import { useSelector, useDispatch } from "react-redux";
import { pixelBackgroundVars } from "@ui/themes";
import theme from "@ui/themes.module.css";
import styles from "./UI.module.css";
import { switchUi, toggleUi } from "@store/gameReducer";
import Abilities from "@components/Abilities";
import Alchemist from "@components/Alchemist";
import Altar from "@components/Altar";
import Arcanum from "@components/Arcanum";
import ArcanumTabs from "@components/ArcanumTabs";
import Armory from "@components/Armory";
import Bestiary from "@components/Bestiary";
import BiomeSelect from "@components/BiomeSelect";
import Blacksmith from "@components/Blacksmith";
import ConfirmReturn from "@components/ConfirmReturn";
import Character from "@components/Character";
import CharacterSelect from "@components/CharacterSelect";
import Equipment from "@components/Equipment";
import Header from "@components/Header";
import HUD from "@components/HUD";
import HintToast from "@components/HintToast";
import ErrorOverlay from "@components/ErrorOverlay";
import InstallBanner from "@components/InstallBanner";
import MainMenu from "@components/MainMenu";
import Merchant from "@components/Merchant";
import QuestBoard from "@components/QuestBoard";
import PoiActionButton, { POI_ACTION_COLOR } from "@components/PoiActionButton";
import DashButton from "@components/DashButton";
import MerchantModeToggle from "@components/MerchantModeToggle";
import Save from "@components/Save";
import Settings from "@components/Settings";
import System from "@components/System";
import UpdateBanner from "@components/UpdateBanner";
import CustomDragLayer from "@components/CustomDragLayer";
import type { RootState } from "@store";
import { AppUpdatesProvider } from "@ui/AppUpdates";

export const MenuContext = createContext<string>("character");

// The menu registry stores components with differing prop contracts and renders
// the active one by spreading its (optional) `props`. A common prop-erased
// component type lets the heterogeneous components share one registry entry.
type MenuComponent = React.ComponentType<Record<string, unknown>>;

interface MenuConfig {
    component: MenuComponent;
    title: string;
    // Overrides the default blue title colour in the header (shops use pink).
    titleColor?: string;
    // Optional controls rendered in the header next to the title (e.g. the
    // Merchant's Buy/Sell toggle). Reads its own state from the store.
    headerControls?: React.FC;
    navigation?: boolean;
    props?: Record<string, unknown>;
    close?: boolean;
    // Shows the coin balance in the header (shops and the inventory).
    coins?: boolean;
    // When set, the close button navigates back to the previous screen instead
    // of closing the whole overlay (e.g. Settings opened from the main menu).
    back?: boolean;
    // Keeps the framed container within the screen and scrolls the screen's
    // content inside it, for screens that can outgrow the viewport (Settings).
    // Opt-in: other screens' tooltips and drag layers must not be clipped.
    scroll?: boolean;
    type?: string;
}

// The concrete components declare their own prop shapes; the registry treats
// them uniformly, so each is widened to the shared MenuComponent type.
const asMenuComponent = <P,>(component: React.ComponentType<P>): MenuComponent =>
    component as unknown as MenuComponent;

const UI: React.FC = () => {
    const dispatch = useDispatch();
    const menu = useSelector((state: RootState) => state.game.menu);
    const previousMenu = useSelector((state: RootState) => state.game.previousMenu);
    const showHUD = useSelector((state: RootState) => state.game.showHUD);
    const showUi = useSelector((state: RootState) => state.game.showUi);

    const config: Record<string, MenuConfig> = {
        // Shops (Phase 13) are POI-only: opened from their town building, closed
        // with the X. `close: true` gives the framed container a title + close
        // button without the Navigation tab bar (which no longer lists shops).
        alchemist: {
            component: asMenuComponent(Alchemist),
            title: "Alchemist",
            titleColor: POI_ACTION_COLOR,
            close: true,
        },
        arcanum: {
            component: asMenuComponent(Arcanum),
            title: "Arcanum",
            titleColor: POI_ACTION_COLOR,
            // Merge / Craft tabs beside the title (#582).
            headerControls: ArcanumTabs,
            close: true,
            coins: true,
        },
        armory: {
            component: asMenuComponent(Armory),
            title: "Armory",
            titleColor: POI_ACTION_COLOR,
            close: true,
            coins: true,
        },
        blacksmith: {
            component: asMenuComponent(Blacksmith),
            title: "Blacksmith",
            titleColor: POI_ACTION_COLOR,
            close: true,
            coins: true,
            // Fits the screen: long recipe/schematic lists scroll inside, so the
            // picker actions stay visible on phones.
            scroll: true,
        },
        // The town quest board (#1165): opening it pays what is due.
        questboard: {
            component: asMenuComponent(QuestBoard),
            title: "Quest board",
            titleColor: POI_ACTION_COLOR,
            close: true,
            coins: true,
            scroll: true,
        },
        merchant: {
            component: asMenuComponent(Merchant),
            title: "Merchant",
            // Shop titles are the pink of the town "Enter" button.
            titleColor: POI_ACTION_COLOR,
            headerControls: MerchantModeToggle,
            close: true,
            coins: true,
        },
        // Altar of Ascension path picker (ascension step 6): POI-only, no
        // navigation tabs, so the loadout cannot be edited at the altar.
        altar: {
            component: asMenuComponent(Altar),
            title: "Altar of Ascension",
            titleColor: POI_ACTION_COLOR,
            close: true,
            coins: true,
            // Fits the screen: the path list scrolls inside, so the cost line
            // and the Begin Trial / Respec button stay visible on phones.
            scroll: true,
        },
        biomeSelect: {
            component: asMenuComponent(BiomeSelect),
            title: "Choose a Biome",
            // Cancellable: closing leaves the player standing in town.
            close: true,
        },
        confirmReturn: {
            component: asMenuComponent(ConfirmReturn),
            title: "Return to Town",
            close: true,
        },
        character: {
            component: asMenuComponent(Character),
            title: "Character",
            navigation: true,
            coins: true,
        },
        equipment: {
            component: asMenuComponent(Equipment),
            title: "Equipment",
            navigation: true,
            coins: true,
        },
        abilities: {
            component: asMenuComponent(Abilities),
            title: "Abilities",
            navigation: true,
            coins: true,
            scroll: true,
        },
        // Personal screen, like Character/Equipment/Abilities (#636).
        bestiary: {
            component: asMenuComponent(Bestiary),
            title: "Bestiary",
            navigation: true,
            coins: true,
            scroll: true,
        },
        menu: {
            component: asMenuComponent(MainMenu),
            title: "Main Menu",
        },
        save: {
            component: asMenuComponent(Save),
            title: "Pick a Game Save",
            close: true,
            back: true,
        },
        select: {
            component: asMenuComponent(CharacterSelect),
            title: "Character Select",
        },
        settings: {
            component: asMenuComponent(Settings),
            title: "Settings",
            close: true,
            back: true,
            scroll: true,
        },
        system: {
            component: asMenuComponent(System),
            title: "System",
            close: true,
        },
    };

    // Unknown keys fall back to Equipment, like no menu at all.
    const CurrentMenu = (menu ? config[menu] : undefined) ?? config.equipment!;
    const isSystem = menu === "system";
    // The title screen (#382) is not a menu: it drops the header chrome and the
    // framed pixel-background panel, filling the overlay as a plain full-screen
    // splash so the logo and actions stay centered and visible on mobile.
    const isTitle = menu === "menu";

    const containerClassName = isTitle
        ? styles.titleScreen
        : isSystem
          ? undefined
          : theme.pixelBackground;
    const containerStyle: React.CSSProperties | undefined = isTitle
        ? undefined
        : {
              ...(isSystem ? {} : pixelBackgroundVars()),
              margin: "0 auto",
              padding: "calc(1em + 6px) 1em 1em",
              width: isSystem ? "200px" : "100%",
              // A flex item won't shrink below its content by default; let every
              // screen shrink so the frame (100% tall, below the header) stops at
              // the bottom of the screen and its content gets a bounded height.
              minHeight: 0,
          };

    // Screens flagged `back` return to the previous screen on close; everything
    // else closes the overlay entirely (the original behavior).
    const handleClose = () => {
        if (CurrentMenu.back) {
            dispatch(switchUi(previousMenu ?? "menu"));
        } else {
            dispatch(toggleUi(menu));
        }
    };

    return (
        <div className={styles.uiContainer}>
            {showHUD && <HUD />}
            {showHUD && <DashButton />}
            <PoiActionButton />
            <HintToast />
            <ErrorOverlay />
            <div className={styles.bannerStack}>
                <UpdateBanner />
                <InstallBanner />
            </div>
            {showUi && (
                <div className={styles.uiMain}>
                    {!isTitle && (
                        <div className={styles.headerContainer}>
                            <Header config={CurrentMenu} toggleUi={handleClose} />
                        </div>
                    )}
                    <div
                        id={CurrentMenu.title.toLowerCase().replace(" ", "-")}
                        data-testid="menu-container"
                        className={containerClassName}
                        style={containerStyle}
                    >
                        {!isTitle && <CustomDragLayer />}
                        <MenuContext.Provider value={menu || "equipment"}>
                            {CurrentMenu.scroll ? (
                                <div className={styles.menuScroll} data-testid="menu-scroll">
                                    <CurrentMenu.component {...CurrentMenu.props} />
                                </div>
                            ) : (
                                <CurrentMenu.component {...CurrentMenu.props} />
                            )}
                        </MenuContext.Provider>
                    </div>
                </div>
            )}
        </div>
    );
};

const UIWithUpdates: React.FC = () => (
    <AppUpdatesProvider>
        <UI />
    </AppUpdatesProvider>
);

export default UIWithUpdates;
