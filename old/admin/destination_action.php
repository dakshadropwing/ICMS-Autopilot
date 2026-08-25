<?php
include('../connection.php');
if(isset($_POST['rate_submit']))
{
   $venid=$_REQUEST['id'];
   $zonid=$_REQUEST['id2'];
   
             $requry="select * from t_rate_details where f_venid ='$venid' AND f_rateby='Zone'";
			 $resql=mysql_query($requry);
			 $rerws=mysql_fetch_array($resql);			
			 $fiid= $rerws['f_rateid'];
  
             $zrequry="select * from t_zone_details where f_rateid ='$fiid' AND f_zone='$zonid'";
			 $zresql=mysql_query($zrequry);
			 $zrerws=mysql_fetch_array($zresql);			
			 $zfiid= $zrerws['f_zoid'];

$addRows=isset($_POST['addrow'])?$_POST['addrow']:'';	

	for($i=1;$i<=$addRows;$i++)

	{

	  $incr_id="select * from t_idgen where f_name ='t_zone_price'";

	  $sql_id=mysql_query($incr_id);

	  $row_id=mysql_fetch_array($sql_id);

	  $gen_id1=$row_id['f_id'];	

	 

	  $auto_id=$gen_id1+1;	

	

	  $item_sql="insert into t_zone_price values('$auto_id','$zfiid','".$_POST['stuff_'.$i]."','".$_POST['weit_'.$i]."','".$_POST['rate_'.$i]."','Active')";

	 $item_qry=mysql_query($item_sql) or die(mysql_error());

	

		if($item_qry)

			{
				mysql_query("update t_idgen set f_id='$auto_id' where f_name ='t_zone_price'");	

			}
	}


}




?>