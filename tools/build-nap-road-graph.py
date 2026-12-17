#!/usr/bin/env python3
"""Build a public OSM-only pedestrian graph from a cropped .osm XML extract."""
import argparse, datetime, json, math, os, xml.etree.ElementTree as ET
from pathlib import Path

ALLOWED = {"residential","living_street","unclassified","tertiary","tertiary_link","secondary","secondary_link","primary","primary_link","service","pedestrian","footway","path","steps","track","road","cycleway"}
FOOT_OK = {"yes","designated","permissive","official"}
BLOCK = {"no","private","customers","destination","delivery","permit","agricultural","forestry","use_sidepath"}
BARRIERS = {"gate","lift_gate","swing_gate","fence","wall","block","bollard","chain","turnstile","stile","kissing_gate","cycle_barrier"}

def tags(e):
    return {t.get("k"): t.get("v") for t in e.findall("tag")}

def allowed(t):
    h=t.get("highway")
    if h not in ALLOWED or t.get("area") == "yes" or t.get("construction") or t.get("ford") == "yes" or t.get("motorroad") == "yes":
        return False
    if t.get("foot:conditional") or t.get("access:conditional") or t.get("oneway:foot") not in (None,"no"):
        return False
    if t.get("foot") in BLOCK or (t.get("foot") and t.get("foot") not in FOOT_OK):
        return False
    if h=="cycleway" and t.get("foot") not in FOOT_OK:
        return False
    return t.get("foot") in FOOT_OK or t.get("access") in (None,"yes","permissive","designated","official")

def build(xml, bbox, source_date):
    south,west,north,east=bbox
    coords,blocked,ways={},set(),[]
    for _,e in ET.iterparse(xml,events=("end",)):
        if e.tag=="node":
            p=(float(e.get("lat")),float(e.get("lon")))
            if south<=p[0]<=north and west<=p[1]<=east:
                ident=e.get("id");coords[ident]=p;t=tags(e)
                if t.get("foot") in BLOCK or t.get("access") in BLOCK or t.get("foot:conditional") or t.get("access:conditional") or (t.get("barrier") in BARRIERS and t.get("foot") not in FOOT_OK):
                    blocked.add(ident)
            e.clear()
        elif e.tag=="way":
            if allowed(tags(e)):
                ways.append([n.get("ref") for n in e.findall("nd")])
            e.clear()
        elif e.tag=="relation":
            e.clear()
    ids,points,edges={},[],set()
    def idx(key):
        if key not in ids:
            ids[key]=len(points);points.append(coords[key])
        return ids[key]
    for way in ways:
        for a,b in zip(way,way[1:]):
            if a==b or a not in coords or b not in coords or a in blocked or b in blocked or coords[a]==coords[b]:
                continue
            x,y=idx(a),idx(b);edges.add(tuple(sorted((x,y))))
    if not edges or len(points)>300000 or len(edges)>600000:
        raise ValueError("Empty or oversized graph; verify coverage or reduce bbox")
    return {"version":1,"sourceDate":source_date,"source":"OpenStreetMap contributors via Geofabrik; ODbL 1.0","bbox":bbox,"nodes":points,"edges":sorted(edges)}

def main():
    p=argparse.ArgumentParser();p.add_argument("input");p.add_argument("output")
    p.add_argument("--bbox",nargs=4,type=float,required=True,metavar=("S","W","N","E"))
    p.add_argument("--source-date",required=True)
    a=p.parse_args();s,w,n,e=a.bbox
    if not (-90<=s<n<=90 and -180<=w<e<=180 and (n-s)*(e-w)<=0.1):
        p.error("Expected small regional bbox in S W N E order")
    datetime.date.fromisoformat(a.source_date)
    data=build(a.input,a.bbox,a.source_date)
    out=Path(a.output);out.parent.mkdir(parents=True,exist_ok=True);tmp=out.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,separators=(",",":")),encoding="utf-8")
    if tmp.stat().st_size>30000000:
        tmp.unlink();raise ValueError("Graph exceeds 30 MB")
    os.replace(tmp,out)
    print(f"Graph: {len(data['nodes'])} nodes; {len(data['edges'])} edges; {out.stat().st_size} bytes")
if __name__=="__main__":main()
