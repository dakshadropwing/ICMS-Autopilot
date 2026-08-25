<?php
include('../connection.php');

if(isset($_REQUEST['search_submit']))
{
	$name=$_REQUEST['secusto'];
	$fromd=$_REQUEST['fromdat'];
	$todate=$_REQUEST['todat'];
	
	$search = "select sh.*,in.* from t_ship_details AS sh LEFT JOIN t_invoice AS in ON sh.f_customer=in.f_custno where sh.f_customer!=''";
if($fromd!="" && $todate=="")
{

$search=$search."and in.f_indate>='$fromd'";
}
if($todate!="" && $fromd=="")
{

$search=$search."and in.f_indate<='$todate'";
}
if($fromd!='' && $todate!='')
{
$search=$search."and in.f_indate BETWEEN '$fromd' and '$todate'";
}
if($name!='')
{
$search=$search."and td.f_domain_name='$dname'";
}
$search_qry = mysql_query($search);
}

?>
