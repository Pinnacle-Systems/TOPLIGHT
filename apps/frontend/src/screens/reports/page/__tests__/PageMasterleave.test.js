globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const TestRenderer = require('react-test-renderer');

jest.mock('react-native', () => {
    const mockReact = require('react');
    return {
        ScrollView: (props) => mockReact.createElement('ScrollView', props, props.children),
        Platform: {
            OS: 'android',
            select: (spec) => spec.android ?? spec.default,
        },
        StyleSheet: {
            create: (styles) => styles,
        },
        Text: (props) => mockReact.createElement('Text', props, props.children),
        TouchableOpacity: (props) => mockReact.createElement('TouchableOpacity', props, props.children),
        View: (props) => mockReact.createElement('View', props, props.children),
        useWindowDimensions: () => ({ width: 400, height: 800 }),
    };
});

jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => {
    const mockReact = require('react');
    return (props) => mockReact.createElement('Icon', props);
});

jest.mock('react-native-paper', () => ({
    MD3DarkTheme: { colors: {} },
    MD3LightTheme: { colors: {} },
}));

jest.mock('@react-navigation/native', () => ({
    DarkTheme: { colors: {} },
    DefaultTheme: { colors: {} },
}));

jest.mock('../../../../theme', () => {
    const { createAppTheme } = require('../../../../theme/createTheme');
    const lightTheme = createAppTheme('light');
    return {
        useAppTheme: () => ({ theme: lightTheme }),
    };
});

const { Common_Context } = require('../../../../context/CommonContext');
const PageMasterLeave = require('../PageMasterleave').default;

describe('PageMasterleave', () => {
    test('renders only registered report destinations for admin users without leaving broken routes', () => {
        const navigate = jest.fn();
        let renderer;

        TestRenderer.act(() => {
            renderer = TestRenderer.create(
                React.createElement(
                    Common_Context.Provider,
                    { value: { admin: 1, page: [] } },
                    React.createElement(PageMasterLeave, {
                        navigation: { navigate, canGoBack: () => false },
                    }),
                ),
            );
        });

        const textValues = renderer.root
            .findAllByType('Text')
            .map((node) => {
                const { children } = node.props;
                return Array.isArray(children) ? children.join('') : children;
            });

        expect(textValues).toContain('Onduty Report');
        expect(textValues).toContain('Attendance Report');
        expect(textValues).not.toContain('Leave Report');
        expect(textValues).not.toContain('Permission Report');
        expect(textValues).toContain('2 Available');

        const cardButtons = renderer.root.findAllByType('TouchableOpacity');
        expect(cardButtons).toHaveLength(2);

        TestRenderer.act(() => {
            cardButtons[0].props.onPress();
            cardButtons[1].props.onPress();
        });
        expect(navigate).toHaveBeenNthCalledWith(1, 'onduty_report');
        expect(navigate).toHaveBeenNthCalledWith(2, 'ATTENDANCEREPORT');
    });
});
