globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const TestRenderer = require('react-test-renderer');

let lastPickerProps = null;

jest.mock('react-native', () => {
    const mockReact = require('react');
    return {
        ActivityIndicator: (props) => mockReact.createElement('ActivityIndicator', props),
        Modal: (props) => (props.visible ? mockReact.createElement('Modal', props, props.children) : null),
        Platform: {
            OS: 'android',
            select: (spec) => spec.android ?? spec.default,
        },
        StyleSheet: {
            create: (styles) => styles,
        },
        Text: (props) => mockReact.createElement('Text', props, props.children),
        TouchableOpacity: (props) => mockReact.createElement('TouchableOpacity', props, props.children),
        TouchableWithoutFeedback: (props) => mockReact.createElement('TouchableWithoutFeedback', props, props.children),
        View: (props) => mockReact.createElement('View', props, props.children),
    };
});

jest.mock('@react-native-community/datetimepicker', () => {
    const mockReact = require('react');
    return (props) => {
        lastPickerProps = props;
        return mockReact.createElement('DateTimePicker', props);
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

jest.mock('../../../theme', () => {
    const { createAppTheme } = require('../../../theme/createTheme');
    const lightTheme = createAppTheme('light');
    return {
        useAppTheme: () => ({ theme: lightTheme }),
    };
});

const ManualPunchTimeModal = require('../ManualPunchTimeModal').default;
const { formatDateTimeInIST } = require('../../../utils/istDateUtils');

describe('ManualPunchTimeModal', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        lastPickerProps = null;
    });

    test('renders employee info and lets user pick and confirm a manual punch time', () => {
        const onConfirm = jest.fn();
        const employee = { idcard: '100003', empname: 'ARAVIND', lastInout: null };
        let renderer;

        TestRenderer.act(() => {
            renderer = TestRenderer.create(
                React.createElement(ManualPunchTimeModal, {
                    visible: true,
                    employee,
                    punchType: 'IN',
                    onCancel: jest.fn(),
                    onConfirm,
                }),
            );
        });

        const buttons = renderer.root.findAllByType('TouchableOpacity');
        const selectorButton = buttons.find((b) =>
            String(b.props.accessibilityLabel || '').startsWith('Select punch time'),
        );

        TestRenderer.act(() => {
            selectorButton.props.onPress();
        });

        expect(lastPickerProps).not.toBeNull();
        const picked = new Date('2026-12-09T09:15:30+05:30');

        TestRenderer.act(() => {
            lastPickerProps.onChange({ type: 'set' }, picked);
        });

        const updatedTexts = renderer.root
            .findAllByType('Text')
            .map((node) => (Array.isArray(node.props.children) ? node.props.children.join('') : node.props.children));
        expect(updatedTexts).toContain('09:15 AM');

        const confirmBtn = renderer.root
            .findAllByType('TouchableOpacity')
            .find((b) => {
                const textNode = b.findAllByType('Text')[0];
                const label = Array.isArray(textNode?.props?.children)
                    ? textNode.props.children.join('')
                    : textNode?.props?.children;
                return label === 'Confirm Punch In';
            });

        expect(confirmBtn.props.disabled).toBe(false);
        TestRenderer.act(() => {
            confirmBtn.props.onPress();
        });

        expect(onConfirm).toHaveBeenCalledTimes(1);
        const confirmedDate = onConfirm.mock.calls[0][0];
        expect(formatDateTimeInIST(confirmedDate)).toBe('2026-12-09T09:15:00.000+05:30');
    });

    test('disables confirm and shows inline error if punch out time is earlier than last punch in', () => {
        const onConfirm = jest.fn();
        const employee = {
            idcard: '100003',
            empname: 'ARAVIND',
            lastInout: '1',
            punchIn: '10:30:00',
            allPunches: [{ inout: 1, atttime: '10:30:00' }],
        };
        let renderer;

        TestRenderer.act(() => {
            renderer = TestRenderer.create(
                React.createElement(ManualPunchTimeModal, {
                    visible: true,
                    employee,
                    punchType: 'OUT',
                    onCancel: jest.fn(),
                    onConfirm,
                }),
            );
        });

        const selectorButton = renderer.root
            .findAllByType('TouchableOpacity')
            .find((b) => String(b.props.accessibilityLabel || '').startsWith('Select punch time'));

        TestRenderer.act(() => {
            selectorButton.props.onPress();
        });

        TestRenderer.act(() => {
            lastPickerProps.onChange({ type: 'set' }, new Date('2026-12-09T09:45:00+05:30'));
        });

        const texts = renderer.root
            .findAllByType('Text')
            .map((node) => (Array.isArray(node.props.children) ? node.props.children.join('') : node.props.children));
        expect(texts).toContain('Punch out time cannot be earlier than last punch in (10:30 AM).');

        const confirmBtn = renderer.root
            .findAllByType('TouchableOpacity')
            .find((b) => {
                const textNode = b.findAllByType('Text')[0];
                const label = Array.isArray(textNode?.props?.children)
                    ? textNode.props.children.join('')
                    : textNode?.props?.children;
                return label === 'Confirm Punch Out';
            });
        expect(confirmBtn.props.disabled).toBe(true);
    });

    test('does not allow selecting a future punch time', () => {
            const onConfirm = jest.fn();
            let renderer;

            TestRenderer.act(() => {
                renderer = TestRenderer.create(
                    React.createElement(ManualPunchTimeModal, {
                        visible: true,
                        employee: { idcard: '100003', empname: 'ARAVIND', lastInout: null },
                        punchType: 'IN',
                        onCancel: jest.fn(),
                        onConfirm,
                    }),
                );
            });

            const selectorButton = renderer.root
                .findAllByType('TouchableOpacity')
                .find((b) => String(b.props.accessibilityLabel || '').startsWith('Select punch time'));

            TestRenderer.act(() => {
                selectorButton.props.onPress();
            });

            expect(lastPickerProps.maximumDate).toBeInstanceOf(Date);

            TestRenderer.act(() => {
                lastPickerProps.onChange({ type: 'set' }, new Date(2099, 11, 31, 23, 59, 0));
            });

            const texts = renderer.root
                .findAllByType('Text')
                .map((node) => (Array.isArray(node.props.children) ? node.props.children.join('') : node.props.children));
            expect(texts).toContain('Punch time cannot be in the future.');

            const confirmBtn = renderer.root
                .findAllByType('TouchableOpacity')
                .find((b) => {
                    const textNode = b.findAllByType('Text')[0];
                    const label = Array.isArray(textNode?.props?.children)
                        ? textNode.props.children.join('')
                        : textNode?.props?.children;
                    return label === 'Confirm Punch In';
                });

            expect(confirmBtn.props.disabled).toBe(true);
            TestRenderer.act(() => {
                confirmBtn.props.onPress();
            });
            expect(onConfirm).not.toHaveBeenCalled();
    });
});
