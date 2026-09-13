#!/usr/bin/env ruby
# منصة مقاولون — a workflow file that PARSES and has no duplicate keys.
#
# NAMED FOR WHAT IT CHECKS, not for what it is FOR. `mokawlon-40` tested the
# boundary rather than the claim: a job with neither `runs-on` nor `steps` gets
# exit 0 here, and GitHub refuses it identically — «This run likely failed
# because of a workflow file issue», zero jobs. So of the ways to earn that
# message this covers two: does-not-parse, and duplicate mapping keys.
# A job missing `runs-on`, an unknown top-level key, a malformed `on:`, a broken
# `${{ }}` — all pass.
#
# The rest is `actionlint`'s job and that is a dependency decision rather than a
# fifty-line script, which is a reason to leave it and say so rather than to
# imply coverage that is not here. The two causes covered include the one that
# actually bit, and duplicate keys are the one a parser HIDES — the case a
# general linter is least likely to be reached for, because nothing looks wrong.
#
# `ci.yml` gained a second `env:` on one step — a duplicate mapping key — and
# the whole run failed with «This run likely failed because of a workflow file
# issue» and ZERO jobs. Not one check ran, and the push had already happened.
#
# A PLAIN YAML PARSE DOES NOT CATCH IT. Psych, PyYAML and most others take the
# last duplicate and say nothing, so `YAML.load_file` on the broken file parses
# cleanly — measured, not assumed. The only check that finds it is one that
# walks the document for repeated keys, which is what this does.
#
# The shape is the day's own lesson: I reached for a YAML parse, found the
# module unavailable, wrote "(no yaml module; skipping parse check)" and pushed
# anyway. A check that could not run is a check that did not run, and I had
# spent the day removing exactly that from the schema.
require 'psych'

def duplicates(node, path, out)
  case node
  when Psych::Nodes::Mapping
    seen = {}
    node.children.each_slice(2) do |k, v|
      key = k.respond_to?(:value) ? k.value : k.to_s
      if seen[key]
        out << "#{path}/#{key}  (line #{k.start_line + 1}, first at #{seen[key]})"
      else
        seen[key] = k.start_line + 1
      end
      duplicates(v, "#{path}/#{key}", out)
    end
  when Psych::Nodes::Sequence
    node.children.each_with_index { |c, i| duplicates(c, "#{path}[#{i}]", out) }
  when Psych::Nodes::Document, Psych::Nodes::Stream
    node.children.each { |c| duplicates(c, path, out) }
  end
  out
end

bad = false
Dir.glob('.github/workflows/*.y*ml').sort.each do |f|
  begin
    doc = Psych.parse_file(f)
  rescue => e
    warn "#{f}: does not parse — #{e.message}"
    bad = true
    next
  end
  dups = duplicates(doc, File.basename(f), [])
  next if dups.empty?
  warn "#{f}: duplicate keys — GitHub will refuse this file and run NOTHING:"
  dups.each { |d| warn "  #{d}" }
  bad = true
end
exit(bad ? 1 : 0)
