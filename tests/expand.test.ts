import chalk from "chalk-template";
import * as DataExpander from "../src/data-expander.js";
import {expandText, expandVariables} from "../src/expand.js";
import assert from "assert";
import {AssertionError} from "assert";

test.concurrent("VAR w.o. brackets positive", () => {
    const expanded = expandText("$VAR", {VAR: "success"});
    expect(expanded).toBe("success");
});

test.concurrent("VAR w.o. brackets negative", () => {
    const expanded = expandText("$VAR", {UNSET_VAR: "success"});
    expect(expanded).toBe("");
});

test.concurrent("VAR w. brackets postive", () => {
    const expanded = expandText("${VAR}", {VAR: "success"});
    expect(expanded).toBe("success");
});

test.concurrent("VAR w. brackets negative", () => {
    const expanded = expandText("${VAR}", {UNSET_VAR: "success"});
    expect(expanded).toBe("");
});

test.concurrent("VAR w/ escapes", () => {
    const expanded = expandText("$$VAR $$$VAR $$$$VAR", {VAR: "success"});
    expect(expanded).toBe("$VAR $success $$VAR");
});

test.concurrent("expandVariables resolves chains in any order", () => {
    const expanded = expandVariables({C: "${B}/c", B: "$A/b", A: "a"});
    expect(expanded).toEqual({C: "a/b/c", B: "a/b", A: "a"});
});

test.concurrent("expandVariables leaves a variable's reference to itself empty", () => {
    const expanded = expandVariables({PATH_LIKE: "$PATH_LIKE:/bin", OTHER: "$PATH_LIKE"});
    expect(expanded).toEqual({PATH_LIKE: ":/bin", OTHER: ":/bin"});
});

test.concurrent("expandVariables keeps escaped dollars for the caller to unescape", () => {
    const expanded = expandVariables({A: "$$B", B: "b"});
    expect(expanded).toEqual({A: "$$B", B: "b"});
});

test.concurrent("expandVariables does not mutate its input", () => {
    const input = {A: "$B", B: "b"};
    expandVariables(input);
    expect(input).toEqual({A: "$B", B: "b"});
});

test.concurrent("expandVariables stays fast with thousands of variables", () => {
    const variables: {[key: string]: string} = {};
    for (let i = 0; i < 3000; i++) {
        variables[`V${i}`] = i % 5 ? `value-${i}` : `\${V${i - 1}}/x`;
    }
    const started = performance.now();
    const expanded = expandVariables(variables);
    expect(expanded.V5).toBe("value-4/x");
    // Copying the map once per variable took tens of seconds here.
    expect(performance.now() - started).toBeLessThan(2000);
});

test.concurrent("reference finds a circular chain across jobs", () => {
    const gitlabData = {
        "job-a": {script: [{referenceData: ["job-b", "script"]}]},
        "job-b": {script: [{referenceData: ["job-a", "script"]}]},
    };
    expect(() => DataExpander.reference(gitlabData, gitlabData)).toThrow("!reference circular chain detected [job-a,script]");
});

test.concurrent("reference accepts data that several references share", () => {
    const gitlabData: any = {
        ".shared": {script: ["echo shared"]},
        "job-a": {script: {referenceData: [".shared", "script"]}, after_script: {referenceData: [".shared", "script"]}},
    };
    DataExpander.reference(gitlabData, gitlabData);
    expect(gitlabData["job-a"]).toEqual({script: ["echo shared"], after_script: ["echo shared"]});
});

test.concurrent("reference stays fast with thousands of jobs", () => {
    const gitlabData: any = {".rules": {rules: Array.from({length: 50}, (_, i) => ({if: `$V${i}`, variables: {A: "a"}}))}};
    for (let i = 0; i < 3000; i++) {
        gitlabData[`job-${i}`] = {script: ["echo"], rules: {referenceData: [".rules", "rules"]}, variables: {V: `${i}`}};
    }
    const started = performance.now();
    DataExpander.reference(gitlabData, gitlabData);
    expect(gitlabData["job-1"].rules).toHaveLength(50);
    // Serializing the whole data after every key took tens of seconds here.
    expect(performance.now() - started).toBeLessThan(2000);
});

test.concurrent("Expand null", () => {
    const expanded = expandText(null, {});
    expect(expanded).toBe(null);
});

test.concurrent("extends invalid job", () => {
    try {
        DataExpander.jobExtends({
            "test-job": {extends: ["build-job"]},
        });
        expect(true).toBe(false);
    } catch (e) {
        assert(e instanceof AssertionError, "e is not instanceof AssertionError");
        expect(e.message).toBe(chalk`{blueBright build-job} is unspecified, used by {blueBright test-job} extends`);
    }
});

test.concurrent("extends infinite loop", () => {
    try {
        DataExpander.jobExtends({
            "build-job": {extends: ["test-job"]},
            "test-job": {extends: ["build-job"]},
        });
        expect(true).toBe(false);
    } catch (e) {
        assert(e instanceof AssertionError, "e is not instanceof AssertionError");
        expect(e.message).toBe(chalk`{blueBright test-job}: circular dependency detected in \`extends\``);
    }
});

test.concurrent("extends simple", () => {
    const gitlabData = {
        "test-job": {
            extends: ["build-job"],
        },
        "build-job": {
            script: ["echo \"Hello, world!\""],
        },
    };

    DataExpander.jobExtends(gitlabData);

    const expected = {
        "test-job": {
            script: ["echo \"Hello, world!\""],
        },
        "build-job": {
            script: ["echo \"Hello, world!\""],
        },
    };

    expect(gitlabData).toEqual(expected);
});
