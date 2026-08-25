<?php 
@header ("Content-type:text/xml");
include("../connection.php");


 $id=$_GET['id'];
 
        $qu="select * from t_booklet  where f_awb='$id'";
		$sq=mysql_query($qu);
		$rw=mysql_fetch_array($sq);
		$stat=$rw['f_bstatus'];
		if($stat!='')
		{
			
			if($stat=="Booking")
			{
					echo "";
					echo "-";
					echo ""; 
					echo "-";
					echo ""; 
					echo "-";
					echo "";
					echo "-";
					echo "";
					echo "-";
					echo "Not Available";
			}
			else
			{
			
			$qury="select bk.*,cu.*,ve.* from t_booklet AS bk LEFT JOIN t_cust_details AS cu ON cu.f_cust_id = bk.f_comname LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=bk.f_vendorna where bk.f_awb='$id'";
			
					$sql=mysql_query($qury);
					$rws=mysql_fetch_array($sql);
					
					
					echo $rws['f_comname'];
					echo "-";
					echo $rws['f_vendorna'];  
					echo "-";
					echo $rws['f_cust_name']; 
					echo "-";
					echo $rws['f_phone'];
					echo "-";
					echo $rws['f_fuel'];
					echo "-";
					echo "Available";
			}

    }
    else
	{
					echo "";
					echo "-";
					echo ""; 
					echo "-";
					echo ""; 
					echo "-";
					echo "";
					echo "-";
					echo "";
					echo "-";
					echo "New Number";
			}

?>