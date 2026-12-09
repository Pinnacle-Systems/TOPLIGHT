globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const TestRenderer = require('react-test-renderer');

let capturedPanConfig = null;
const mockAnimatedValueSetValue = jest.fn();
const mockAnimatedValueInterpolate = jest.fn(() => 'interpolated');
const mockTimingStart = jest.fn((cb) => cb && cb({ finished: true }));
const mockSpringStart = jest.fn((cb) => cb && cb({ finished: true }));

jest.mock('react-native', () => {
    const mockReact = require('react');
    return {
        Animated: {
            Value: jest.fn(() => ({
                setValue: mockAnimatedValueSetValue,
                interpolate: mockAnimatedValueInterpolate,
            })),
            timing: jest.fn(() => ({ start: mockTimingStart })),
            spring: jest.fn(() => ({ start: mockSpringStart })),
            View: (props) => mockReact.createElement('AnimatedView', props, props.children),
        },
        PanResponder: {
            create: jest.fn((config) => {
                capturedPanConfig = config;
                return { panHandlers: { testPanHandler: true } };
            }),
        },
        Platform: {
            OS: 'android',
            select: (spec) => spec.android ?? spec.default,
        },
        StyleSheet: {
            create: (styles) => styles,
        },
        Text: (props) => mockReact.createElement('Text', props, props.children),
        View: (props) => mockReact.createElement('View', props, props.children),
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
    const { createAppTheme: buildTheme } = require('../../../theme/createTheme');
    const lightTheme = buildTheme('light');
    return {
        useAppTheme: () => ({ theme: lightTheme }),
    };
});

const SwipeableCard = require('../SwipeableCard').default;

describe('SwipeableCard', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        capturedPanConfig = null;
    });

    test('renders children with default Approve and Reject labels', () => {
        let renderer;
        TestRenderer.act(() => {
            renderer = TestRenderer.create(
                React.createElement(
                    SwipeableCard,
                    { onSwipeRight: jest.fn(), onSwipeLeft: jest.fn() },
                    React.createElement('ChildCard', null, 'Request Card'),
                ),
            );
        });

        const texts = renderer.root
            .findAllByType('Text')
            .map((node) => node.props.children);
        expect(texts).toEqual(['Approve', 'Reject']);
        expect(renderer.root.findByType('ChildCard').props.children).toBe('Request Card');
    });

    test('invokes onSwipeRight when swiped past positive threshold and onSwipeLeft when swiped past negative threshold', () => {
        const onSwipeRight = jest.fn();
        const onSwipeLeft = jest.fn();

        TestRenderer.act(() => {
            TestRenderer.create(
                React.createElement(
                    SwipeableCard,
                    { onSwipeRight, onSwipeLeft, threshold: 95 },
                    React.createElement('View'),
                ),
            );
        });

        expect(capturedPanConfig.onMoveShouldSetPanResponder(null, { dx: 25, dy: 2 })).toBe(true);
        expect(capturedPanConfig.onMoveShouldSetPanResponder(null, { dx: 10, dy: 20 })).toBe(false);

        capturedPanConfig.onPanResponderRelease(null, { dx: 110 });
        expect(onSwipeRight).toHaveBeenCalledTimes(1);
        expect(onSwipeLeft).not.toHaveBeenCalled();

        capturedPanConfig.onPanResponderRelease(null, { dx: -110 });
        expect(onSwipeLeft).toHaveBeenCalledTimes(1);
    });

    test('snaps back without invoking callbacks when swipe does not exceed threshold', () => {
        const onSwipeRight = jest.fn();
        const onSwipeLeft = jest.fn();

        TestRenderer.act(() => {
            TestRenderer.create(
                React.createElement(
                    SwipeableCard,
                    { onSwipeRight, onSwipeLeft, threshold: 95 },
                    React.createElement('View'),
                ),
            );
        });

        capturedPanConfig.onPanResponderRelease(null, { dx: 60 });
        capturedPanConfig.onPanResponderRelease(null, { dx: -60 });

        expect(onSwipeRight).not.toHaveBeenCalled();
        expect(onSwipeLeft).not.toHaveBeenCalled();
    });

    test('blocks gesture capture when disabled and uses updated callbacks after re-render', () => {
        const firstRight = jest.fn();
        const secondRight = jest.fn();
        let renderer;

        TestRenderer.act(() => {
            renderer = TestRenderer.create(
                React.createElement(
                    SwipeableCard,
                    { onSwipeRight: firstRight, onSwipeLeft: jest.fn(), disabled: true },
                    React.createElement('View'),
                ),
            );
        });

        expect(capturedPanConfig.onMoveShouldSetPanResponder(null, { dx: 40, dy: 0 })).toBe(false);

        TestRenderer.act(() => {
            renderer.update(
                React.createElement(
                    SwipeableCard,
                    { onSwipeRight: secondRight, onSwipeLeft: jest.fn(), disabled: false },
                    React.createElement('View'),
                ),
            );
        });

        expect(capturedPanConfig.onMoveShouldSetPanResponder(null, { dx: 40, dy: 0 })).toBe(true);
        capturedPanConfig.onPanResponderRelease(null, { dx: 120 });
        expect(firstRight).not.toHaveBeenCalled();
        expect(secondRight).toHaveBeenCalledTimes(1);
    });
});
