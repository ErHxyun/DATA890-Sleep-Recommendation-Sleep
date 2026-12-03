#!/usr/bin/env bash
# Downloads the public datasets used to validate the app's pipeline across devices.
#
#   bash pipeline/download_datasets.sh [group ...]     (default: core)
#
# Groups:
#   core      Fitbit: LifeSnaps (Zenodo, 615 MB, CC BY 4.0) + PMData (Simula, 1.4 GB)
#   samsung   Galaxy Active 2 HRV + sleep diaries (Figshare, ~55 MB of CSVs, CC BY;
#             the 19.7 GB raw_data.zip is skipped)
#   apple     SleepAccel: Apple Watch HR + motion with PSG labels (PhysioNet, 2.2 GB, open)
#   bidsleep  BIDSleep: 47 people x 3-7 nights, Apple Watch heart rate + EEG sleep stages
#             (PhysioNet, open). Only hr.csv and labels.mat per night (a few hundred MB);
#             the raw accelerometer files that make up most of the 27.9 GB are skipped
#   all       core + samsung + apple + bidsleep
#
# Files land in datasets/ (git-ignored). Downloads resume if interrupted; finished
# datasets are skipped. Restricted datasets are NOT downloaded here: GLOBEM (PhysioNet
# credentialed access) and OpenMyHeartCounts (Harvard Dataverse DUA) need an account first.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/datasets"
mkdir -p "$DATA"

fetch() { # url dest
  echo "  ↓ $(basename "$2")"
  curl -fL --retry 5 --retry-delay 5 -C - -o "$2" "$1"
}

done_marker() { [[ -f "$1/.complete" ]]; }

lifesnaps() {
  local dir="$DATA/lifesnaps"
  done_marker "$dir" && { echo "LifeSnaps: already downloaded"; return; }
  echo "LifeSnaps (Yfantidou et al., Scientific Data 2022, CC BY 4.0)"
  mkdir -p "$dir"
  fetch "https://zenodo.org/api/records/7229547/files/rais_anonymized.zip/content" "$dir/rais_anonymized.zip"
  unzip -q -o "$dir/rais_anonymized.zip" -d "$dir"
  touch "$dir/.complete"
}

pmdata() {
  local dir="$DATA/pmdata"
  done_marker "$dir" && { echo "PMData: already downloaded"; return; }
  echo "PMData (Thambawita et al., ACM MMSys 2020)"
  mkdir -p "$dir"
  fetch "https://datasets.simula.no/downloads/pmdata.zip" "$dir/pmdata.zip"
  # The archive holds one folder per participant (p01 ... p16); skip the food photos.
  unzip -q -o "$dir/pmdata.zip" -x '*.jpg' '*.jpeg' '*.png' -d "$dir"
  touch "$dir/.complete"
}

samsung() {
  local dir="$DATA/samsung-hrv-diary"
  done_marker "$dir" && { echo "Samsung HRV + sleep diary: already downloaded"; return; }
  echo "Galaxy Active 2 HRV + sleep diaries (Scientific Data 2025, CC BY)"
  mkdir -p "$dir"
  fetch "https://ndownloader.figshare.com/files/52669385" "$dir/sensor_hrv_filtered.csv"
  fetch "https://ndownloader.figshare.com/files/52669391" "$dir/sensor_hrv.csv"
  fetch "https://ndownloader.figshare.com/files/52669394" "$dir/survey.csv"
  fetch "https://ndownloader.figshare.com/files/52669397" "$dir/sleep_diary.csv"
  fetch "https://ndownloader.figshare.com/files/52669388" "$dir/README.docx"
  touch "$dir/.complete"
}

physionet() { # slug version dir label
  local dir="$DATA/$3"
  done_marker "$dir" && { echo "$4: already downloaded"; return; }
  echo "$4 (PhysioNet, open access)"
  mkdir -p "$dir"
  fetch "https://physionet.org/content/$1/get-zip/$2/" "$dir/$1-$2.zip"
  unzip -q -o "$dir/$1-$2.zip" -d "$dir"
  touch "$dir/.complete"
}

bidsleep() {
  local dir="$DATA/apple-bidsleep"
  done_marker "$dir" && { echo "BIDSleep: already downloaded"; return; }
  echo "BIDSleep (PhysioNet, open access): heart rate + sleep stages only"
  local base="https://physionet.org/files/bidsleep-dataset/1.0.1"
  mkdir -p "$dir"
  for subject in $(curl -fsL "$base/" | grep -oE 'href="Bidslab[0-9]+/"' | cut -d'"' -f2 | tr -d /); do
    for night in $(curl -fsL "$base/$subject/" | grep -oE 'href="[0-9]+/"' | cut -d'"' -f2 | tr -d /); do
      mkdir -p "$dir/$subject/$night"
      for file in hr.csv labels.mat; do
        [[ -s "$dir/$subject/$night/$file" ]] && continue
        curl -fsL --retry 5 -o "$dir/$subject/$night/$file" "$base/$subject/$night/$file"
      done
    done
    echo "  ✓ $subject"
  done
  touch "$dir/.complete"
}

groups=("${@:-core}")
for group in "${groups[@]}"; do
  case "$group" in
    core) lifesnaps; pmdata ;;
    lifesnaps) lifesnaps ;;
    pmdata) pmdata ;;
    samsung) samsung ;;
    apple) physionet sleep-accel 1.0.0 apple-sleepaccel "SleepAccel (Walch et al., SLEEP 2019)" ;;
    bidsleep) bidsleep ;;
    all) lifesnaps; pmdata; samsung
         physionet sleep-accel 1.0.0 apple-sleepaccel "SleepAccel (Walch et al., SLEEP 2019)"
         bidsleep ;;
    *) echo "unknown group: $group" >&2; exit 1 ;;
  esac
done
echo "Done. Data is in $DATA"
