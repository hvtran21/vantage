/// <reference types="node" />
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const root = join(import.meta.dirname, '..');

function sourceFiles(dir: string): string[] {
    return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
            ? sourceFiles(join(dir, entry.name))
            : /\.tsx?$/.test(entry.name)
              ? [join(dir, entry.name)]
              : [],
    );
}

const FIXED = new Set([
    'Switch',
    'TouchableOpacity',
    'TouchableHighlight',
    'LayoutAnimation',
    'withDecay',
    'withRepeat',
    'withSequence',
    'withClamp',
]);
const SCROLLS = new Set([
    'scrollTo',
    'scrollToEnd',
    'scrollToOffset',
    'scrollToIndex',
    'scrollToItem',
    'scrollToLocation',
]);
const LENGTHS = new Set(['duration', 'animationDuration', 'delay', 'transitionDuration']);
const NAMED = new Set(['animation', 'animationName', 'animationType']);

function unscaledAnimations(source: string, file = 'sample.tsx'): string[] {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found: string[] = [];
    const calls = (node: ts.Node | undefined, name: string) =>
        !!node && ts.isCallExpression(node) && node.expression.getText(tree) === name;
    const report = (node: ts.Node, what: string) => {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
        found.push(`${file}:${line + 1}  ${what}`);
    };
    const dependsOnScale = (node: ts.Node | undefined) =>
        !!node && /\bscale\b/.test(node.getText(tree));
    const option = (node: ts.Node | undefined, name: string) =>
        node && ts.isObjectLiteralExpression(node)
            ? node.properties.find((p) => p.name?.getText(tree) === name)
            : undefined;

    const visit = (node: ts.Node) => {
        if (ts.isImportSpecifier(node)) {
            const name = (node.propertyName ?? node.name).text;
            const from = (node.parent.parent.parent.moduleSpecifier as ts.StringLiteral).text;
            if (FIXED.has(name)) report(node, `${name} can't follow the setting`);
            if (from === 'react-native' && name === 'Animated') {
                report(node, 'use Reanimated, which this test understands');
            }
        } else if (ts.isPropertyAssignment(node)) {
            const name = node.name.getText(tree);
            if (LENGTHS.has(name) && !calls(node.initializer, 'scaleMs')) {
                report(node, `${name} without scaleMs`);
            }
            const timed =
                option(node.parent, 'transitionSpec') ?? option(node.parent, 'animationDuration');
            const kind = node.initializer.getText(tree);
            if (NAMED.has(name) && kind !== "'timing'" && !timed) {
                const value = ts.isIdentifier(node.initializer)
                    ? declared(node.initializer.text)
                    : node.initializer;
                if (!dependsOnScale(value)) report(node, `${name} without the motion scale`);
            }
        } else if (ts.isShorthandPropertyAssignment(node)) {
            const name = node.name.text;
            if (LENGTHS.has(name) || NAMED.has(name) || name === 'animated') {
                report(node, `${name} should be written out here`);
            }
        } else if (ts.isJsxAttribute(node)) {
            const name = node.name.getText(tree);
            const value =
                node.initializer && ts.isJsxExpression(node.initializer)
                    ? node.initializer.expression
                    : node.initializer;
            if ((name === 'entering' || name === 'exiting') && !calls(value, 'withMotion')) {
                report(node, `${name} without withMotion`);
            }
            if (name === 'layout') report(node, 'layout animations have no length to scale');
            if (name === 'transition' && !calls(value, 'scaleMs')) {
                report(node, 'transition without scaleMs');
            }
            if (name === 'animationType' && !dependsOnScale(value)) {
                report(node, 'animationType without the motion scale');
            }
        } else if (ts.isJsxOpeningLikeElement(node) && node.tagName.getText(tree) === 'Modal') {
            const names = node.attributes.properties.map((p) => p.name?.getText(tree));
            if (!names.includes('animationType')) report(node, 'Modal without animationType');
        } else if (ts.isCallExpression(node)) {
            const name = ts.isPropertyAccessExpression(node.expression)
                ? node.expression.name.text
                : node.expression.getText(tree);
            const [first, second] = node.arguments;
            if (name === 'withTiming' && !option(second, 'duration')) {
                report(node, 'withTiming without its own duration');
            }
            if (name === 'withSpring' && !calls(second, 'scaleSpring')) {
                report(node, 'withSpring without scaleSpring');
            }
            if ((name === 'duration' || name === 'delay') && !calls(first, 'scaleMs')) {
                report(node, `${name}() without scaleMs`);
            }
            const animated = option(first, 'animated');
            const jumps = animated?.getText(tree) === 'animated: false';
            if (SCROLLS.has(name) && !jumps && !dependsOnScale(animated)) {
                report(node, `${name} without animated tied to the motion scale`);
            }
        }
        ts.forEachChild(node, visit);
    };

    const declared = (name: string): ts.Node | undefined => {
        let match: ts.Node | undefined;
        const look = (node: ts.Node) => {
            if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) {
                match = node.initializer;
            }
            ts.forEachChild(node, look);
        };
        look(tree);
        return match;
    };

    visit(tree);
    return found;
}

test('every animation follows the motion setting', () => {
    const files = [...sourceFiles('app'), ...sourceFiles('components')];
    assert.deepEqual(
        files.flatMap((file) => unscaledAnimations(readFileSync(join(root, file), 'utf8'), file)),
        [],
    );
});

const UNSAFE = [
    'p.value = withTiming(1);',
    'p.value = withTiming(\n    1,\n    { duration: 300 },\n);',
    'const FADE_MS = 200; p.value = withTiming(1, { duration: FADE_MS });',
    'const config = { duration: 200 }; p.value = withTiming(1, config);',
    'const duration = 200; p.value = withTiming(1, { duration });',
    'p.value = withSpring(1);',
    'p.value = withSpring(1, POP);',
    "import { withRepeat } from 'react-native-reanimated';",
    '<Animated.View entering={FadeIn} />;',
    '<Animated.View entering={withMotion(scale, () => FadeIn.duration(300))} />;',
    '<Animated.View layout={LinearTransition} />;',
    '<Image transition={200} />;',
    '<Image transition={FADE} />;',
    'list.scrollToOffset({ offset: 0 });',
    'list.scrollToEnd();',
    'view.scrollTo({ y: 0, animated: true });',
    "import { Animated } from 'react-native';",
    "import { Switch } from 'react-native';",
    "import { TouchableOpacity as Touch } from 'react-native';",
    '<Modal visible />;',
    '<Modal animationType="fade" />;',
    "<Stack screenOptions={{ animation: 'fade' }} />;",
    "const style = { animationName: 'spin', animationDuration: '1s' };",
];

const SAFE = [
    'p.value = withTiming(1, { duration: scaleMs(scale, 200) });',
    'p.value = withSpring(1, scaleSpring(scale, POP));',
    '<Animated.View entering={withMotion(scale, () => FadeIn.duration(scaleMs(scale, 300)))} />;',
    '<Image transition={scaleMs(scale, 200)} />;',
    'view.scrollTo({ y: 0, animated: scale !== 0 });',
    'view.scrollTo({ y: 0, animated: false });',
    'list.scrollToOffset({ offset: 0, animated: false });',
    "<Modal animationType={scale === 0 ? 'none' : 'fade'} />;",
    "const push = scale === 0 ? 'none' : 'slide_from_right'; <S options={{ animation: push }} />;",
];

test('the check itself catches what it should', () => {
    assert.deepEqual(
        UNSAFE.filter((sample) => unscaledAnimations(sample).length === 0),
        [],
    );
    assert.deepEqual(
        SAFE.filter((sample) => unscaledAnimations(sample).length > 0),
        [],
    );
});
