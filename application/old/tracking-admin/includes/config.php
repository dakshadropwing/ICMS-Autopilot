<?php
error_reporting(0);
date_default_timezone_set('Asia/Calcutta');
try{
$con = new PDO('mysql:host=localhost;dbname=uniex_track','uniex_track','track@2017');
} catch(PDOException $e){
die("Database Connection Failed..");
}


function paginate($page,$path,$tr,$limit,$condition,$tab) {
if($page > 1){
$first = 1;
//echo("<a href=\"$path?$condition&page=$first$tab\">First</a>&nbsp;");
echo("<li><a href=\"$path?$condition&page=$first$tab\">&laquo;&laquo;</a></li>");
}

if($page > 1){
$pageprev = $page-1;
//echo("<a href=\"$path?$condition&page=$pageprev$tab\">PREV</a>&nbsp;");
echo("<li><a href=\"$path?$condition&page=$pageprev$tab\">&laquo;</a></li>");
}

$numofpages = ceil($tr / $limit);
if($numofpages >= 10) {
if($page <= $numofpages-10) { $tpages = $page+10; $start = $page; } else { $tpages = $numofpages; $start = $numofpages-9; }
} else {
$start = 1;
$tpages = $numofpages;
}
for($i = $start; $i <=$tpages ; $i++){
if($page == $i){
//echo($i."&nbsp;");
echo("<li class=\"active\"><a>$i</a></li>");
}else
//echo("<a href=\"$path?$condition&page=$i$tab\">$i</a>&nbsp;");
echo("<li><a href=\"$path?$condition&page=$i$tab\">$i</a></li>");
}

if($page < $numofpages){
$pagenext = ($page + 1);
//echo ("<a href=\"$path?$condition&page=$pagenext$tab\">NEXT</a>");
echo ("<li><a href=\"$path?$condition&page=$pagenext$tab\">&raquo;</a></li>");
}
if($page != $numofpages){
$last = $numofpages;
//echo("&nbsp;<a href=\"$path?$condition&page=$last$tab\">Last</a>");
echo("<li><a href=\"$path?$condition&page=$last$tab\">&raquo;&raquo;</a></li>");
}
}

function paginate2($page,$path,$tr,$limit,$condition,$tab) {
if($page > 1){
$first = 1;
//echo("<a href=\"$path?$condition&page=$first$tab\">First</a>&nbsp;");
echo("<li><a href=\"$path$condition&page=$first$tab\">&laquo;&laquo;</a></li>");
}

if($page > 1){
$pageprev = $page-1;
//echo("<a href=\"$path?$condition&page=$pageprev$tab\">PREV</a>&nbsp;");
echo("<li><a href=\"$path$condition&page=$pageprev$tab\">&laquo;</a></li>");
}

$numofpages = ceil($tr / $limit);
if($numofpages >= 10) {
if($page <= $numofpages-10) { $tpages = $page+10; $start = $page; } else { $tpages = $numofpages; $start = $numofpages-9; }
} else {
$start = 1;
$tpages = $numofpages;
}
for($i = $start; $i <=$tpages ; $i++){
if($page == $i){
//echo($i."&nbsp;");
echo("<li class=\"active\"><a>$i</a></li>");
}else
//echo("<a href=\"$path?$condition&page=$i$tab\">$i</a>&nbsp;");
echo("<li><a href=\"$path$condition&page=$i$tab\">$i</a></li>");
}

if($page < $numofpages){
$pagenext = ($page + 1);
//echo ("<a href=\"$path?$condition&page=$pagenext$tab\">NEXT</a>");
echo ("<li><a href=\"$path$condition&page=$pagenext$tab\">&raquo;</a></li>");
}
if($page != $numofpages){
$last = $numofpages;
//echo("&nbsp;<a href=\"$path?$condition&page=$last$tab\">Last</a>");
echo("<li><a href=\"$path$condition&page=$last$tab\">&raquo;&raquo;</a></li>");
}
}
?>