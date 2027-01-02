/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as ng from '@angular/compiler';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { BN } from './bn';
import { EN } from './en';

const APP = `${process.cwd()}/projects/storefront/src/app`;
const BANGLA = /[\u0980-\u09ff]/;
const LATIN_WORD = /[A-Za-z]{2,}/;

/** Files with English that no shopper reads as part of a page, and why. */
const STAYS_ENGLISH: Readonly<Record<string, string>> = {
  'core/analytics-events.ts': 'names of events, as Facebook and Google define them',
  'core/interceptors.ts': 'headers of requests',
  'core/structured-data.ts': 'for search engines, which read the English pages',
  'core/theme.ts': 'shown to staff in the admin',
};

/** Names and examples that are written the same in both languages. */
const SAME_IN_BOTH =
  /^(?:Google Play|App Store|WhatsApp|Facebook|Instagram|Messenger|English|SheCozy|01X+|SC100123)$/;

/** Attributes and inputs whose value is read by people, on the screen or aloud. */
const READ_BY_PEOPLE =
  /^(?:aria-(?:label|description|roledescription|valuetext)|placeholder|title|alt|message|text|heading|hint|caption|label|innerHTML|.*(?:Label|Text|Title))$/;

/** One word with a capital letter, such as a label, or a sentence. Class names and addresses are neither. */
const READS_LIKE_TEXT =
  /^[^A-Za-z/#.[@]*[A-Z][a-z]+(?:[\s.…!?,:;'’–-]|$)|^[a-z]+(?: [a-z]+)+[.!?]$/;

interface Finding {
  readonly where: string;
  readonly text: string;
}

const needsBangla = (text: string): boolean =>
  LATIN_WORD.test(text) && !SAME_IN_BOTH.test(text.trim());

/** The texts an expression in a template can show, without message keys and compared values. */
class ExpressionReader extends ng.RecursiveAstVisitor {
  readonly texts: string[] = [];

  override visitLiteralPrimitive(literal: ng.LiteralPrimitive): void {
    if (typeof literal.value === 'string') this.texts.push(literal.value);
  }

  override visitTemplateLiteralElement(element: ng.TemplateLiteralElement): void {
    this.texts.push(element.text);
  }

  override visitPropertyRead(read: ng.PropertyRead, context: unknown): void {
    this.readField(read.name);
    super.visitPropertyRead(read, context);
  }

  override visitSafePropertyRead(read: ng.SafePropertyRead, context: unknown): void {
    this.readField(read.name);
    super.visitSafePropertyRead(read, context);
  }

  override visitInterpolation(interpolation: ng.Interpolation, context: unknown): void {
    this.texts.push(...interpolation.strings);
    super.visitInterpolation(interpolation, context);
  }

  override visitBinary(binary: ng.Binary, context: unknown): void {
    if (!/^[=!]==?$/.test(binary.operation)) super.visitBinary(binary, context);
  }

  override visitConditional({ trueExp, falseExp }: ng.Conditional): void {
    this.readPair([trueExp, falseExp]);
  }

  override visitCall({ receiver, args }: ng.Call): void {
    const isTranslated = receiver instanceof ng.PropertyRead && receiver.name === 't';
    if (!isTranslated) this.readPair(args);
  }

  override visitPipe(pipe: ng.BindingPipe): void {
    if (pipe.name !== 't') pipe.exp.visit(this);
  }

  /** The API has a text twice: `name_en`, and `name_bn` for Bangla pages. */
  private readField(name: string): void {
    if (name.endsWith('_en')) this.texts.push(name);
    if (name.endsWith('_bn')) this.texts.push('বাংলা');
  }

  /** `bn ? 'সাইজ' : 'Size'` and `pick('Size', 'সাইজ')` hold both languages. */
  private readPair(parts: readonly ng.AST[]): void {
    const texts = parts.map(textsOf);
    if (!texts.flat().some((text) => BANGLA.test(text))) this.texts.push(...texts.flat());
  }
}

function textsOf(expression: ng.AST): readonly string[] {
  const reader = new ExpressionReader();
  expression.visit(reader);
  return reader.texts;
}

/** What a template says in English only. */
class TemplateReader extends ng.TmplAstRecursiveVisitor {
  readonly findings: Finding[] = [];

  constructor(
    private readonly file: string,
    private readonly firstLine: number,
  ) {
    super();
  }

  override visitText(text: ng.TmplAstText): void {
    this.note([text.value], text);
  }

  override visitBoundText(text: ng.TmplAstBoundText): void {
    this.note(textsOf(text.value), text);
  }

  override visitTextAttribute(attribute: ng.TmplAstTextAttribute): void {
    if (READ_BY_PEOPLE.test(attribute.name)) this.note([attribute.value], attribute);
  }

  override visitBoundAttribute(attribute: ng.TmplAstBoundAttribute): void {
    if (READ_BY_PEOPLE.test(attribute.name)) this.note(textsOf(attribute.value), attribute);
  }

  override visitLetDeclaration(declaration: ng.TmplAstLetDeclaration): void {
    this.note(
      textsOf(declaration.value).filter((text) => READS_LIKE_TEXT.test(text)),
      declaration,
    );
  }

  private note(texts: readonly string[], { sourceSpan }: ng.TmplAstNode): void {
    const where = `${this.file}:${this.firstLine + sourceSpan.start.line}`;
    this.findings.push(...texts.filter(needsBangla).map((text) => ({ where, text })));
  }
}

function readTemplate(html: string, file: string, firstLine = 1): readonly Finding[] {
  const { nodes, errors } = ng.parseTemplate(html, file);
  if (errors?.length) throw new Error(`${file}: ${errors[0].msg}`);
  const reader = new TemplateReader(file, firstLine);
  ng.tmplAstVisitAll(reader, nodes);
  return reader.findings;
}

/** What the code of a file says in English only. */
function readCode(source: ts.SourceFile): readonly Finding[] {
  const findings: Finding[] = [];
  const visit = (node: ts.Node): void => {
    if (isNeverShown(node)) return;
    const text = textOf(node);
    if (text !== null && READS_LIKE_TEXT.test(text) && needsBangla(text) && !hasBangla(node))
      findings.push({ where: `${source.fileName}:${lineOf(node, source)}`, text });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

const lineOf = (node: ts.Node, source: ts.SourceFile): number =>
  source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

/** Types, names, compared values, message keys, templates (read on their own) and errors the code handles itself. */
function isNeverShown(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return true;
  if (ts.isNewExpression(node)) return node.expression.getText() === 'Error';
  if (ts.isCallExpression(node)) return /(?:^|\.)t$/.test(node.expression.getText());
  if (ts.isPropertyAssignment(node)) return /^template(?:Url)?$/.test(node.name.getText());
  if (!ts.isStringLiteralLike(node)) return false;
  const isName = ts.isPropertyAssignment(parent) && parent.name === node;
  const isCompared =
    ts.isCaseClause(parent) ||
    (ts.isBinaryExpression(parent) && /^[=!]==?$/.test(parent.operatorToken.getText()));
  return isName || isCompared;
}

const textOf = (node: ts.Node): string | null =>
  ts.isStringLiteralLike(node)
    ? node.text
    : ts.isTemplateExpression(node)
      ? [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join('…')
      : null;

/** `pick('Size', 'সাইজ')`, `['Size', 'সাইজ']`, `bn ? 'সাইজ' : 'Size'` or `{ en: 'Size', bn: 'সাইজ' }`. */
function hasBangla(node: ts.Node): boolean {
  const { parent } = node;
  if (!parent || ts.isStatement(parent) || ts.isFunctionLike(parent)) return false;
  return partnersOf(node, parent).some((partner) => BANGLA.test(partner)) || hasBangla(parent);
}

function partnersOf(node: ts.Node, parent: ts.Node): readonly string[] {
  if (ts.isConditionalExpression(parent))
    return [parent.whenTrue, parent.whenFalse]
      .filter((branch) => branch !== node)
      .map((branch) => branch.getText());
  if (ts.isCallExpression(parent))
    return parent.arguments.filter((other) => other !== node).map((other) => other.getText());
  if (ts.isArrayLiteralExpression(parent)) return parent.elements.map((each) => textOf(each) ?? '');
  if (!ts.isPropertyAssignment(node) || !ts.isObjectLiteralExpression(parent)) return [];
  const name = node.name.getText();
  const banglaNames = name === 'en' ? ['bn'] : [`${name}Bn`, `${name.replace(/_en$/, '')}_bn`];
  return parent.properties
    .filter((other) => banglaNames.includes(other.name?.getText() ?? ''))
    .map((other) => other.getText());
}

/** The templates of a file: the one written inside the component, or the .html file it names. */
function templatesOf(source: ts.SourceFile): readonly Finding[] {
  const findings: Finding[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.initializer)) {
      const value = node.initializer;
      const name = node.name.getText();
      if (name === 'template')
        findings.push(...readTemplate(value.text, source.fileName, lineOf(value, source)));
      if (name === 'templateUrl') {
        const file = join(dirname(source.fileName), value.text);
        findings.push(...readTemplate(readFileSync(join(APP, file), 'utf8'), file));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

/** A text in both languages. */
interface Pair {
  readonly where: string;
  readonly en: string;
  readonly bn: string;
}

/** Every `{ en: 'Size', bn: 'সাইজ' }` in the code of a file. */
function pairsIn(source: ts.SourceFile): readonly Pair[] {
  const pairs: Pair[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const [en, bn] = ['en', 'bn'].map((name) => textNamed(node, name));
      if (en !== null && bn !== null)
        pairs.push({ where: `${source.fileName}:${lineOf(node, source)}`, en, bn });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return pairs;
}

function textNamed(object: ts.ObjectLiteralExpression, name: string): string | null {
  const property = object.properties.find((each) => each.name?.getText() === name);
  return property && ts.isPropertyAssignment(property) ? textOf(property.initializer) : null;
}

const parse = (name: string, code: string): ts.SourceFile =>
  ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
const inOneLine = ({ where, text }: Finding): string =>
  `${where}  ${text.replace(/\s+/g, ' ').trim()}`;

const sources = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .filter((file) => !file.startsWith('core/i18n/'))
  .map((file) => parse(file, readFileSync(join(APP, file), 'utf8')));

// Reads the whole source tree, which takes long on a slow disk.
describe('a shopper who reads Bangla', { timeout: 30_000 }, () => {
  it('finds no English text in a template', () => {
    expect(sources.flatMap(templatesOf).map(inOneLine)).toEqual([]);
  });

  it('finds no English text that comes from the code', () => {
    const shown = sources.filter(({ fileName }) => !(fileName in STAYS_ENGLISH));
    expect(shown.flatMap(readCode).map(inOneLine)).toEqual([]);
  });
});

describe('the Bangla of the catalog and of the pages', () => {
  const keys = Object.keys(EN) as (keyof typeof EN)[];
  const pairs: readonly Pair[] = [
    ...keys.map((key) => ({ where: key, en: EN[key], bn: BN[key] })),
    ...sources.flatMap(pairsIn),
  ];
  const wrong = (isWrong: (pair: Pair) => boolean): readonly string[] =>
    pairs.filter(isWrong).map(({ where, bn }) => `${where}  ${bn}`);

  it('has the same blanks to fill in as the English', () => {
    const blanks = (text: string): string => `${(text.match(/\{\w+\}/g) ?? []).sort()}`;
    expect(wrong(({ en, bn }) => blanks(en) !== blanks(bn))).toEqual([]);
  });

  it('is written in Bangla letters, each stored in its usual form', () => {
    expect(wrong(({ en, bn }) => needsBangla(en) && !BANGLA.test(bn))).toEqual([]);
    const isUnusual = ({ text }: ts.SourceFile): boolean => text !== text.normalize();
    expect(sources.filter(isUnusual).map(({ fileName }) => fileName)).toEqual([]);
    expect(keys.filter((key) => BN[key] !== BN[key].normalize())).toEqual([]);
  });

  it('ends its sentences with the Bangla full stop', () => {
    const isUnfinished = ({ en, bn }: Pair): boolean =>
      (/[a-z)]\.$/.test(en) && !/[।?!…]$/.test(bn)) || /[\u0980-\u09e5]\.(?:\s|$)/.test(bn);
    expect(wrong(isUnfinished)).toEqual([]);
  });

  it('counts in Bangla digits, but leaves codes, sizes and mobile numbers as they are', () => {
    const digit = /(?<![A-Z\d])(?!01[3-9]\d{8}\b)\d+(?![\dA-Z])/;
    expect(wrong(({ bn }) => digit.test(bn))).toEqual([]);
  });
});

describe('the search for English text', () => {
  const inTemplate = (html: string): string[] =>
    readTemplate(html, 'x.html').map(({ text }) => text);
  const inCode = (code: string): string[] => readCode(parse('x.ts', code)).map(({ text }) => text);

  it('finds it in text, attributes and expressions of a template', () => {
    expect(inTemplate('<p>My orders</p>')).toEqual(['My orders']);
    expect(inTemplate('<input placeholder="Your name" />')).toEqual(['Your name']);
    expect(inTemplate('@if (a) { <b [title]="b ? \'Saving…\' : name">{{ c }}</b> }')).toEqual([
      'Saving…',
    ]);
    expect(inTemplate("<b>{{ busy() ? 'Sending…' : 'Send code' }}</b>")).toEqual([
      'Sending…',
      'Send code',
    ]);
    expect(inTemplate("@let say = busy() ? 'Saving' : 'Save'; {{ say }}")).toEqual([
      'Saving',
      'Save',
    ]);
  });

  it('finds the English name of something without its Bangla one', () => {
    expect(inTemplate('{{ c.name_en }} {{ c?.brand?.title_en }}')).toEqual(['name_en', 'title_en']);
    expect(inTemplate('<div [innerHTML]="p.content_en"></div>')).toEqual(['content_en']);
    expect(inTemplate('{{ i18n.pick(c.name_en, c.name_bn) }}')).toEqual([]);
    expect(inTemplate("{{ i18n.locale() === 'bn' ? c.name_bn : c.name_en }}")).toEqual([]);
  });

  it('accepts message keys, pairs, class names and names that are the same in Bangla', () => {
    expect(inTemplate('<p class="card">{{ \'nav.home\' | t }}</p>')).toEqual([]);
    expect(inTemplate("{{ i18n.locale() === 'bn' ? 'হোম' : 'Home' }}")).toEqual([]);
    expect(inTemplate("{{ i18n.pick('Size', 'সাইজ') }}")).toEqual([]);
    expect(inTemplate('<a aria-label="WhatsApp" title="WhatsApp">Google Play</a>')).toEqual([]);
  });

  it('finds it in code', () => {
    expect(inCode("toasts.error('Please enter your name.')")).toEqual(['Please enter your name.']);
    expect(inCode("const labels = ['Home', 'Office'];")).toEqual(['Home', 'Office']);
    expect(inCode('const title = `Order ${code}`;')).toEqual(['Order …']);
    expect(inCode("const tab = { title: 'Orders', note: 'বাংলা' };")).toEqual(['Orders']);
  });

  it('knows the texts that a page brings itself', () => {
    const page = parse(
      'x.ts',
      "const A = { a: { en: 'Size {n}', bn: 'সাইজ {n}' }, b: { en: 1 } };",
    );
    expect(pairsIn(page)).toEqual([{ where: 'x.ts:1', en: 'Size {n}', bn: 'সাইজ {n}' }]);
  });

  it('accepts pairs, compared values and errors in code', () => {
    expect(inCode("const labels = [{ en: 'Home', bn: 'বাসা' }];")).toEqual([]);
    expect(inCode("const tab = { label: 'Home', labelBn: 'বাসা' };")).toEqual([]);
    expect(inCode("const text = { en: busy ? 'Saving' : 'Save', bn: 'সেভ' };")).toEqual([]);
    expect(inCode("if (event.key === 'Enter') throw new Error('Unsafe payment URL');")).toEqual([]);
    expect(inCode("const look = 'flex min-h-11 items-center';")).toEqual([]);
  });
});
